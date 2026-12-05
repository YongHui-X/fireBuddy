/**
 * A small read-only reader for SQLite database files, used to read a Money Manager backup
 * (.mmbak) on the phone with no native database and no upload. It reads ordinary rowid tables
 * from the file's bytes, following the published SQLite file format: table b-tree pages, overflow
 * pages and the record format. It never writes, and it stops with SqliteReadError on anything it
 * doesn't recognise rather than guess.
 */

export type SqlValue = string | number | null | Uint8Array;

/**
 * Raised when the bytes aren't a SQLite file this reader understands. Check it with
 * isSqliteReadError, not instanceof: the phone's build turns classes into functions, and an
 * Error subclass made that way loses its prototype, so instanceof fails there.
 */
export class SqliteReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SqliteReadError';
  }
}

export const isSqliteReadError = (error: unknown): error is SqliteReadError =>
  error instanceof Error && error.name === 'SqliteReadError';

export interface SqliteFile {
  /** Names of the tables this reader can read. */
  tables: string[];
  /** Every row of a table, keyed by column name. Columns added after a row was written come back null. */
  readTable(name: string): Record<string, SqlValue>[];
}

const MAGIC = 'SQLite format 3\0';
const MAX_ROWS_PER_TABLE = 200_000;

function fail(message = 'This is not a readable database file.'): never {
  throw new SqliteReadError(message);
}

/** SQLite's variable-length integer: up to 9 bytes, big-endian, 7 bits a byte (8 in the 9th). */
function readVarint(buf: Uint8Array, pos: number): [number, number] {
  let value = 0;
  for (let index = 0; index < 9; index += 1) {
    if (pos + index >= buf.length) fail();
    const byte = buf[pos + index];
    if (index === 8) return [value * 256 + byte, pos + 9];
    value = value * 128 + (byte & 0x7f);
    if (!(byte & 0x80)) return [value, pos + index + 1];
  }
  return fail();
}

/** Big-endian two's-complement integer of 1 to 8 bytes. Beyond 2^53 it loses precision, which no amount or date here reaches. */
function readInt(buf: Uint8Array, pos: number, length: number) {
  let value = 0;
  for (let index = 0; index < length; index += 1) value = value * 256 + buf[pos + index];
  return buf[pos] >= 0x80 ? value - 2 ** (8 * length) : value;
}

/** UTF-8 bytes to a string, emoji included. Hermes has no guaranteed TextDecoder, so this is done by hand. */
function decodeUtf8(buf: Uint8Array) {
  const parts: string[] = [];
  let codes: number[] = [];
  for (let index = 0; index < buf.length;) {
    const byte = buf[index];
    let code: number;
    if (byte < 0x80) { code = byte; index += 1; }
    else if (byte >= 0xc0 && byte < 0xe0) { code = ((byte & 0x1f) << 6) | (buf[index + 1] & 0x3f); index += 2; }
    else if (byte >= 0xe0 && byte < 0xf0) { code = ((byte & 0x0f) << 12) | ((buf[index + 1] & 0x3f) << 6) | (buf[index + 2] & 0x3f); index += 3; }
    else if (byte >= 0xf0 && byte < 0xf8) {
      code = ((byte & 0x07) << 18) | ((buf[index + 1] & 0x3f) << 12) | ((buf[index + 2] & 0x3f) << 6) | (buf[index + 3] & 0x3f);
      index += 4;
    } else { code = 0xfffd; index += 1; }
    codes.push(code > 0x10ffff ? 0xfffd : code);
    if (codes.length >= 1024) { parts.push(String.fromCodePoint(...codes)); codes = []; }
  }
  parts.push(String.fromCodePoint(...codes));
  return parts.join('');
}

/** Split a CREATE TABLE statement into its column names, and find the INTEGER PRIMARY KEY column, which SQLite stores as the rowid. */
function parseColumns(sql: string) {
  const body = sql.slice(sql.indexOf('(') + 1, sql.lastIndexOf(')'));
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = '';
  for (const char of body) {
    if (quote) { if (char === quote) quote = null; }
    else if (char === '"' || char === '\'' || char === '`') quote = char;
    else if (char === '[') quote = ']';
    else if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    else if (char === ',' && depth === 0) { parts.push(current); current = ''; continue; }
    current += char;
  }
  parts.push(current);
  const columns: string[] = [];
  let rowidColumn = -1;
  for (const part of parts) {
    const text = part.trim().replace(/\s+/g, ' ');
    if (!text || /^(constraint|primary|unique|check|foreign)\b/i.test(text)) continue;
    const match = /^(?:"([^"]+)"|`([^`]+)`|\[([^\]]+)\]|'([^']+)'|(\S+))(.*)$/.exec(text);
    if (!match) continue;
    if (/^ integer primary key\b/i.test(match[6])) rowidColumn = columns.length;
    columns.push(match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5]);
  }
  return { columns, rowidColumn };
}

/** Open SQLite file bytes for reading. Throws SqliteReadError when the bytes aren't a SQLite file this reader understands. */
export function openSqliteFile(bytes: Uint8Array): SqliteFile {
  if (bytes.length < 512) fail();
  for (let index = 0; index < MAGIC.length; index += 1) if (bytes[index] !== MAGIC.charCodeAt(index)) fail();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rawPageSize = view.getUint16(16);
  const pageSize = rawPageSize === 1 ? 65536 : rawPageSize;
  if (pageSize < 512 || pageSize > 65536 || (pageSize & (pageSize - 1)) !== 0) fail();
  const usable = pageSize - bytes[20];
  if (usable < 480) fail();
  if (view.getUint32(56) > 1) fail('This database stores text in a format FireBuddy cannot read.');
  const pageCount = Math.floor(bytes.length / pageSize);

  const pageStart = (page: number) => {
    if (!Number.isInteger(page) || page < 1 || page > pageCount) fail();
    return (page - 1) * pageSize;
  };

  /** A cell's whole payload, joining overflow pages when it didn't fit on its page. */
  const payload = (pos: number, size: number) => {
    const maxLocal = usable - 35;
    let local = size;
    if (size > maxLocal) {
      const minLocal = Math.floor(((usable - 12) * 32) / 255) - 23;
      const spill = minLocal + ((size - minLocal) % (usable - 4));
      local = spill <= maxLocal ? spill : minLocal;
    }
    if (pos + local > bytes.length) fail();
    if (local === size) return bytes.subarray(pos, pos + size);
    if (pos + local + 4 > bytes.length) fail();
    const out = new Uint8Array(size);
    out.set(bytes.subarray(pos, pos + local), 0);
    let filled = local;
    let next = view.getUint32(pos + local);
    const seen = new Set<number>();
    while (filled < size) {
      if (seen.has(next)) fail();
      seen.add(next);
      const start = pageStart(next);
      const chunk = Math.min(usable - 4, size - filled);
      out.set(bytes.subarray(start + 4, start + 4 + chunk), filled);
      filled += chunk;
      next = view.getUint32(start);
    }
    return out;
  };

  /** Visit every row of the table b-tree rooted at `root`, in rowid order. */
  const walk = (root: number, visit: (rowid: number, data: Uint8Array) => void) => {
    const seen = new Set<number>();
    const visitPage = (page: number, depth: number) => {
      if (depth > 64 || seen.has(page)) fail();
      seen.add(page);
      const start = pageStart(page);
      const header = page === 1 ? start + 100 : start;
      const kind = bytes[header];
      const cells = view.getUint16(header + 3);
      if (kind === 13) {
        for (let index = 0; index < cells; index += 1) {
          const cell = start + view.getUint16(header + 8 + index * 2);
          const [size, afterSize] = readVarint(bytes, cell);
          const [rowid, afterRowid] = readVarint(bytes, afterSize);
          visit(rowid, payload(afterRowid, size));
        }
      } else if (kind === 5) {
        for (let index = 0; index < cells; index += 1) {
          const cell = start + view.getUint16(header + 12 + index * 2);
          visitPage(view.getUint32(cell), depth + 1);
        }
        visitPage(view.getUint32(header + 8), depth + 1);
      } else fail();
    };
    visitPage(root, 0);
  };

  const decodeRecord = (data: Uint8Array): SqlValue[] => {
    const dataView = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const [headerSize, afterHeaderSize] = readVarint(data, 0);
    if (headerSize > data.length) fail();
    const types: number[] = [];
    for (let pos = afterHeaderSize; pos < headerSize;) {
      const [type, next] = readVarint(data, pos);
      types.push(type);
      pos = next;
    }
    const values: SqlValue[] = [];
    let pos = headerSize;
    for (const type of types) {
      const intLengths = [0, 1, 2, 3, 4, 6, 8];
      const length = type <= 6 ? intLengths[type] : type === 7 ? 8 : type >= 12 ? Math.floor((type - 12) / 2) : 0;
      if (pos + length > data.length) fail();
      if (type === 0) values.push(null);
      else if (type <= 6) values.push(readInt(data, pos, length));
      else if (type === 7) values.push(dataView.getFloat64(pos));
      else if (type === 8 || type === 9) values.push(type - 8);
      else if (type >= 12 && type % 2 === 0) values.push(data.slice(pos, pos + length));
      else if (type >= 13) values.push(decodeUtf8(data.subarray(pos, pos + length)));
      else fail();
      pos += length;
    }
    return values;
  };

  const schema = new Map<string, { root: number; columns: string[]; rowidColumn: number }>();
  walk(1, (_rowid, data) => {
    const [type, name, , rootpage, sql] = decodeRecord(data);
    if (type !== 'table' || typeof name !== 'string' || typeof rootpage !== 'number' || typeof sql !== 'string') return;
    if (/without\s+rowid\s*$/i.test(sql) || rootpage < 1) return;
    schema.set(name, { root: rootpage, ...parseColumns(sql) });
  });

  return {
    tables: [...schema.keys()],
    readTable(name) {
      const table = schema.get(name);
      if (!table) fail(`This database has no ${name} table.`);
      const rows: Record<string, SqlValue>[] = [];
      walk(table.root, (rowid, data) => {
        if (rows.length >= MAX_ROWS_PER_TABLE) fail('This database is too large to read.');
        const values = decodeRecord(data);
        const row: Record<string, SqlValue> = {};
        table.columns.forEach((column, index) => {
          row[column] = index === table.rowidColumn && (values[index] ?? null) === null ? rowid : values[index] ?? null;
        });
        rows.push(row);
      });
      return rows;
    },
  };
}
