import { CPF_WITHDRAWAL_LABEL, formatCompactNumber, monthIndex, niceTicks, placeAxisLabels, type FireCalculationResult, type RetirementLumpSum } from '@firebuddy/shared';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { fonts, spacing } from '@/constants/tokens';
import { todaysMoney } from '@/hooks/use-fire-plan';
import { usePrivacy } from '@/lib/privacy';
import { useTheme } from '@/lib/theme';
import { useRegion } from '@/lib/user-profile';

import { AppText } from '../ui/Text';

export interface ChartStage {
  /** YYYY-MM the stage starts. */
  month: string;
  /** Short word before the year at the foot: "Coast 2038", "Part-time 2045". */
  label: string;
  /** Age in that month, shown above the dashed line. */
  age: number;
  /** Legend name when the plan has more than one stage: "Go part-time", "Part-time ends". */
  name?: string;
}

export interface ProjectionChartProps {
  fire: FireCalculationResult;
  /** Depletion month, when the retirement balance first goes below zero. */
  depletion: string | null;
  /** The FIRE stages, each drawn as a dashed line with its year at the foot. */
  stages: readonly ChartStage[];
  height?: number;
  /** Show each month in that year's dollars instead of today's money (PRD 6.6.1, 35). */
  future?: boolean;
}

/** Rough width of an 11px label, so the year labels can be spaced without measuring. */
const labelWidth = (text: string) => text.length * 6.4 + 4;

/**
 * The FIRE Projection in today's money (or each year's dollars) on react-native-svg. Solid lines: recorded values grey,
 * growth blue, drawdown teal. Dashed lines: each FIRE stage in dark ink, the month the money runs
 * out in red, so no two lines share a colour family (owner, 10 Oct 2026). A dark dot marks the
 * amount needed. Ages sit above the dashed lines and years at the foot; neither row ever overlaps
 * (stages win, then the depletion year). The axis starts at zero: when the money runs out the line
 * rests on zero and the red line marks when, with no negative numbers (owner, 10 Oct 2026).
 */
export function ProjectionChart({ fire, depletion, stages, height = 220, future = false }: ProjectionChartProps) {
  const { theme } = useTheme();
  const { reportMoney: money, hidden } = usePrivacy();
  const { isSingapore } = useRegion();
  // Short axis amounts, "S$500k" and "S$1M", keep the plot wide (owner, 25 Nov 2026).
  const compact = (value: number) => money(value, 0).replace(/\d[\d.,\s\u00a0]*/, formatCompactNumber(value));
  const [width, setWidth] = useState(0);
  const plan = fire.plan!;
  const rows = fire.monthlyCashFlows ?? [];
  if (!rows.length) return null;
  if (hidden) return <AppText variant="caption" tone="ink2">Projection hidden while amounts are hidden.</AppText>;

  const real = todaysMoney(fire);
  const value = (amount: number | string, month: string) => (future ? Number(amount) : real(amount, month) ?? 0);

  // Money taken out before retiring (home cash upfront, big costs) is the only thing that makes the
  // Growing line fall; each one gets a ring on the line so the dip explains itself (owner, 11 Oct 2026).
  const withdrawals = new Set(rows.flatMap((row, index) => (row.phase === 'accumulation' && Number(row.lumpSum ?? 0) < 0 ? [index] : [])));
  // Money coming in at once (CPF at 55, a retirement account unlocking) gets a dot and a key entry,
  // so a sudden rise explains itself (owner, 25 Nov 2026).
  const inflows = new Set(rows.flatMap((row, index) => (Number(row.lumpSum ?? 0) > 0 ? [index] : [])));
  const marked = (index: number) => withdrawals.has(index) || inflows.has(index);
  // Sample one point per year plus the retirement and final months so the path stays light, and the
  // months either side of a one-off amount so it reads as a step rather than a year-long slope.
  const sampled = rows.filter((row, index) => index % 12 === 0 || row.month === plan.retirementMonth || index === rows.length - 1 || marked(index) || marked(index + 1));
  const accumulation = sampled.filter((row) => row.phase === 'accumulation' || row.month === plan.retirementMonth).map((row) => ({ month: row.month, value: value(row.balance, row.month) }));
  const drawdown = sampled.filter((row) => row.phase === 'retirement' || row.month === plan.retirementMonth).map((row) => ({ month: row.month, value: value(row.balance, row.month) }));
  const recorded = (fire.actualPath ?? []).map((point) => ({ month: point.date.slice(0, 7), value: Number(point.amount) }));
  const target = fire.fiTarget ? value(fire.fiTarget, plan.retirementMonth) : null;

  const all = [...accumulation, ...drawdown, ...recorded].map((point) => point.value);
  const top = Math.max(...all, target ?? 0, 1);
  const ticks = niceTicks(top, 0);
  const floor = ticks[0]!;
  const ceiling = ticks[ticks.length - 1]!;

  const left = Math.max(...ticks.map((tick) => labelWidth(compact(tick)))) + 6;
  const right = 12;
  const plotW = Math.max(width - left - right, 1);
  const startIndex = Math.min(monthIndex(rows[0]!.month), ...recorded.map((point) => monthIndex(point.month)));
  const span = Math.max(monthIndex(rows[rows.length - 1]!.month) - startIndex, 1);
  const x = (month: string) => left + ((monthIndex(month) - startIndex) / span) * plotW;

  const firstYear = rows[0]!.month.slice(0, 4);
  const lastYear = rows[rows.length - 1]!.month.slice(0, 4);
  const labels = [
    ...stages.map((stage, index) => ({ key: `stage-${index}`, text: `${stage.label} ${stage.month.slice(0, 4)}`, x: x(stage.month), priority: 10 - index, color: theme.ink2, medium: true })),
    ...(depletion ? [{ key: 'depletion', text: `Runs out ${depletion.slice(0, 4)}`, x: x(depletion), priority: 5, color: theme.expense, medium: true }] : []),
    { key: 'first', text: firstYear, x: left, priority: 2, color: theme.ink3, medium: false },
    { key: 'last', text: lastYear, x: width - right, priority: 1, color: theme.ink3, medium: false },
  ];
  const { first: placed, second: placedBelow } = placeTwoRows(labels, left - 4, width);
  const byKey = new Map(labels.map((label) => [label.key, label]));

  // Ages above each dashed line, spaced the same way.
  const depletionAge = depletion ? Math.floor((monthIndex(depletion) - monthIndex(plan.birthMonth)) / 12) : null;
  const ageLabels = [
    ...stages.map((stage, index) => ({ key: `age-${index}`, text: `Age ${stage.age}`, x: x(stage.month), priority: 10 - index, color: theme.ink2 })),
    ...(depletion && depletionAge !== null ? [{ key: 'age-depletion', text: `Age ${depletionAge}`, x: x(depletion), priority: 5, color: theme.expense }] : []),
  ];
  const { first: placedAges, second: placedAgesAbove } = placeTwoRows(ageLabels, left - 4, width);
  const ageByKey = new Map(ageLabels.map((label) => [label.key, label]));

  // Labels that would overlap go on a second row instead of being dropped (owner, 25 Nov 2026).
  const pad = { top: placedAgesAbove.length ? 40 : 26, right, bottom: placedBelow.length ? 38 : 24, left };
  const plotH = height - pad.top - pad.bottom;
  const y = (amount: number) => pad.top + (1 - (Math.max(Math.min(amount, ceiling), floor) - floor) / (ceiling - floor)) * plotH;
  const path = (points: { month: string; value: number }[]) => points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(point.month).toFixed(1)} ${y(point.value).toFixed(1)}`).join(' ');
  const multiStage = stages.length > 1;

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={styles.wrap}>
      {width > 0 ? (
        <Svg width={width} height={height} accessibilityRole="image" accessibilityLabel={future ? 'FIRE projection in future dollars' : "FIRE projection in today's money"}>
          {ticks.map((tick) => (
            <Line key={tick} x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? theme.lineStrong : theme.line} strokeWidth={1} />
          ))}
          {ticks.map((tick) => (
            <SvgText key={`label-${tick}`} x={pad.left - 6} y={y(tick) + 4} fontSize={11} fontFamily={fonts.body.regular} fill={theme.ink3} textAnchor="end">
              {compact(tick)}
            </SvgText>
          ))}
          {stages.map((stage, index) => (
            <Line key={stage.month + stage.label} x1={x(stage.month)} x2={x(stage.month)} y1={pad.top} y2={pad.top + plotH} stroke={theme.ink2} strokeWidth={1.5} strokeDasharray={stageDash(index)} />
          ))}
          {depletion ? <Line x1={x(depletion)} x2={x(depletion)} y1={pad.top} y2={pad.top + plotH} stroke={theme.expense} strokeWidth={1.5} strokeDasharray="5 4" /> : null}
          {recorded.length ? <Path d={path(recorded)} stroke={theme.ink3} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
          {recorded.map((point) => <Circle key={point.month} cx={x(point.month)} cy={y(point.value)} r={3} fill={theme.ink3} />)}
          {accumulation.length > 1 ? <Path d={path(accumulation)} stroke={theme.accent} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
          {drawdown.length > 1 ? <Path d={path(drawdown)} stroke={theme.chartProjection} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
          {[...withdrawals].map((index) => {
            const row = rows[index]!;
            return <Circle key={`out-${row.month}`} cx={x(row.month)} cy={y(value(row.balance, row.month))} r={4.5} fill={theme.surface} stroke={theme.ink2} strokeWidth={2} />;
          })}
          {[...inflows].map((index) => {
            const row = rows[index]!;
            return <Circle key={`in-${row.month}`} cx={x(row.month)} cy={y(value(row.balance, row.month))} r={4.5} fill={theme.income} stroke={theme.surface} strokeWidth={1.5} />;
          })}
          {target !== null ? <Circle cx={x(plan.retirementMonth)} cy={y(target)} r={6} fill={theme.ink} stroke={theme.surface} strokeWidth={2} /> : null}
          {[...placedAges.map((label) => ({ label, row: 0 })), ...placedAgesAbove.map((label) => ({ label, row: 1 }))].map(({ label, row }) => {
            const meta = ageByKey.get(label.key)!;
            return (
              <SvgText key={label.key} x={label.center} y={pad.top - 8 - row * 14} fontSize={11} fontFamily={fonts.body.medium} fill={meta.color} textAnchor="middle">
                {meta.text}
              </SvgText>
            );
          })}
          {[...placed.map((label) => ({ label, row: 0 })), ...placedBelow.map((label) => ({ label, row: 1 }))].map(({ label, row }) => {
            const meta = byKey.get(label.key)!;
            return (
              <SvgText key={label.key} x={label.center} y={pad.top + plotH + 18 + row * 14} fontSize={11} fontFamily={meta.medium ? fonts.body.medium : fonts.body.regular} fill={meta.color} textAnchor="middle">
                {meta.text}
              </SvgText>
            );
          })}
        </Svg>
      ) : null}
      <View style={styles.key}>
        {recorded.length ? <KeyItem color={theme.ink3} label="Recorded" /> : null}
        <KeyItem color={theme.accent} label="Growing" />
        <KeyItem color={theme.chartProjection} label="Drawing down" />
        <KeyItem color={theme.ink} label="Amount needed" dot />
        {[...withdrawals].map((index) => {
          const month = rows[index]!.month;
          return <KeyItem key={`out-${month}`} color={theme.ink2} label={`${costName(plan.lumpSums ?? [], month)} ${month.slice(0, 4)}`} ring />;
        })}
        {[...inflows].map((index) => {
          const month = rows[index]!.month;
          return <KeyItem key={`in-${month}`} color={theme.income} label={`${inflowName(plan, month, isSingapore)} ${month.slice(0, 4)}`} dot />;
        })}
        {multiStage
          ? stages.map((stage, index) => <KeyItem key={`key-${stage.month}-${index}`} color={theme.ink2} label={stage.name ?? stage.label} dashed dotted={index > 0} />)
          : <KeyItem color={theme.ink2} label="FIRE stage" dashed />}
        {depletion ? <KeyItem color={theme.expense} label="Money runs out" dashed /> : null}
      </View>
    </View>
  );
}

/** A later stage's line is dotted, so two stages never look the same. */
function stageDash(index: number) {
  return index === 0 ? '5 4' : '2 3';
}

/** Place labels on one row, then the ones that clash on a second row; only lower-value labels are dropped. */
function placeTwoRows(labels: readonly { key: string; text: string; x: number; priority: number }[], left: number, right: number) {
  const asAxis = (items: typeof labels) => items.map((label) => ({ key: label.key, x: label.x, width: labelWidth(label.text), priority: label.priority }));
  const first = placeAxisLabels(asAxis(labels), left, right);
  const kept = new Set(first.map((label) => label.key));
  // Only named labels (stages, the money running out) earn a second row; plain years can drop.
  const second = placeAxisLabels(asAxis(labels.filter((label) => !kept.has(label.key) && label.priority >= 5)), left, right);
  return { first, second };
}

/** The key's name for money coming in during `month`: CPF at 55, a retirement account, or the typed label. */
function inflowName(plan: NonNullable<FireCalculationResult['plan']>, month: string, isSingapore: boolean) {
  const names = [
    ...(plan.lumpSums ?? []).filter((item) => item.direction === 'in' && item.month === month)
      .map((item) => (item.label === CPF_WITHDRAWAL_LABEL ? 'CPF at 55' : item.label.trim() || 'Money in')),
    ...((plan.deferredAssets ?? []).some((item) => item.availableMonth === month) ? [isSingapore ? 'SRS unlocks' : 'Retirement account unlocks'] : []),
  ];
  const text = names.length ? names.join(', ') : 'Money in';
  return text.length > 24 ? `${text.slice(0, 23)}…` : text;
}

/** The key's name for the big costs paid in `month`: "Home" for the home's cash, else the typed label, shortened. */
function costName(lumpSums: readonly RetirementLumpSum[], month: string) {
  const names = lumpSums
    .filter((item) => item.direction === 'out' && item.month === month)
    .map((item) => (item.label.trim().startsWith('Home:') ? 'Home' : item.label.trim() || 'Big cost'));
  const text = names.length ? names.join(', ') : 'Big cost';
  return text.length > 24 ? `${text.slice(0, 23)}…` : text;
}

function KeyItem({ color, label, dashed, dotted, dot, ring }: { color: string; label: string; dashed?: boolean; dotted?: boolean; dot?: boolean; ring?: boolean }) {
  return (
    <View style={styles.keyItem}>
      {ring ? <View style={[styles.keyDot, styles.keyRing, { borderColor: color }]} /> : dot ? <View style={[styles.keyDot, { backgroundColor: color }]} /> : dashed ? (
        <View style={styles.keyDashes}>
          {(dotted ? [0, 1, 2, 3] : [0, 1, 2]).map((index) => <View key={index} style={[dotted ? styles.keyDot2 : styles.keyDash, { backgroundColor: color }]} />)}
        </View>
      ) : <View style={[styles.keySwatch, { backgroundColor: color }]} />}
      <AppText variant="caption" tone="ink2" numberOfLines={1} style={styles.keyLabel}>{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.sm,
  },
  key: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.md,
    rowGap: spacing.xs,
  },
  keyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  keyLabel: {
    flexShrink: 1,
  },
  keySwatch: {
    width: 18,
    height: 4,
    borderRadius: 2,
  },
  keyDashes: {
    flexDirection: 'row',
    gap: 2,
    width: 18,
  },
  keyDash: {
    width: 4.5,
    height: 2,
    borderRadius: 1,
  },
  keyDot2: {
    width: 2.5,
    height: 2,
    borderRadius: 1,
  },
  keyDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  keyRing: {
    borderWidth: 2,
  },
});
