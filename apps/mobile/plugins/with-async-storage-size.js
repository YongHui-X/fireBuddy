const { withGradleProperties } = require('expo/config-plugins');

const KEY = 'AsyncStorage_db_size_in_MB';

/**
 * Raises the size cap of AsyncStorage's Android database (6 MB by default), which holds every
 * record on the phone (PRD 2.4). iOS has no such cap. Takes effect in the next native build.
 */
module.exports = function withAsyncStorageSize(config, { sizeMB = 100 } = {}) {
  return withGradleProperties(config, (next) => {
    next.modResults = next.modResults.filter((item) => !(item.type === 'property' && item.key === KEY));
    next.modResults.push({ type: 'property', key: KEY, value: String(sizeMB) });
    return next;
  });
};
