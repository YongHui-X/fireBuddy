import { monthIndex, placeAxisLabels } from '@firebuddy/shared';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { fonts } from '@/constants/tokens';
import { usePrivacy } from '@/lib/privacy';
import { useTheme } from '@/lib/theme';

interface IncomeChartProps {
  series: readonly { month: string; value: number }[];
  /** Ages at the first and last points, written above them. */
  startAge: number;
  endAge: number;
  /** The predicted income ceiling: a ring and dashed guide, with its age above and year below. */
  ceiling: { month: string; age: number } | null;
  /** Read out by screen readers, already masked by the caller. */
  accessibilityLabel: string;
  height?: number;
}

/** Rough width of an 11px label, so labels can be spaced without measuring (as ProjectionChart). */
const labelWidth = (text: string) => text.length * 6.4 + 4;

/**
 * Monthly pay from now to the last working month. Like ProjectionChart, its labels are drawn in
 * the SVG and centred on their points: ages above, years below, for both ends and the income
 * ceiling. The amounts sit under it in the card, so the plot carries no money; while amounts are
 * hidden it draws a flat line, so the shape reveals nothing.
 */
export function IncomeChart({ series, startAge, endAge, ceiling, accessibilityLabel, height = 132 }: IncomeChartProps) {
  const { theme } = useTheme();
  const { hidden } = usePrivacy();
  const [width, setWidth] = useState(0);
  const first = series[0];
  const lastPoint = series[series.length - 1];
  const pad = { top: 24, bottom: 22, side: 6 };
  const base = height - pad.bottom;
  const ready = width > 0 && first && lastPoint && series.length > 1;
  const start = first ? monthIndex(first.month) : 0;
  const span = Math.max(1, (lastPoint ? monthIndex(lastPoint.month) : 0) - start);
  const values = series.map((point) => point.value);
  const top = Math.max(...values), low = Math.min(...values);
  // The floor sits below the lowest pay, so growth reads as a rise rather than from zero.
  const floor = low - (top - low) * 0.35;
  const x = (month: string) => pad.side + ((monthIndex(month) - start) / span) * (width - pad.side * 2);
  const y = (value: number) => (hidden || top === floor ? pad.top + (base - pad.top) * 0.45 : pad.top + 6 + (1 - (value - floor) / (top - floor)) * (base - pad.top - 6));
  const line = series.map((point, index) => `${index ? 'L' : 'M'}${x(point.month).toFixed(1)} ${y(point.value).toFixed(1)}`).join(' ');
  const area = ready ? `${line} L${x(lastPoint.month).toFixed(1)} ${base} L${x(first.month).toFixed(1)} ${base} Z` : '';
  const ceilingPoint = ceiling ? series.find((point) => point.month === ceiling.month) : undefined;

  // The ceiling wins a clash, then the end, then the start; placeAxisLabels keeps them apart and inside the width.
  const place = (labels: { key: string; text: string; x: number; priority: number }[]) => {
    const byKey = new Map(labels.map((label) => [label.key, label.text]));
    return placeAxisLabels(labels.map((label) => ({ key: label.key, x: label.x, width: labelWidth(label.text), priority: label.priority })), 0, width)
      .map((label) => ({ ...label, text: byKey.get(label.key)! }));
  };
  const years = ready ? place([
    { key: 'start', text: first.month.slice(0, 4), x: x(first.month), priority: 1 },
    { key: 'end', text: lastPoint.month.slice(0, 4), x: x(lastPoint.month), priority: 2 },
    ...(ceilingPoint ? [{ key: 'ceiling', text: ceilingPoint.month.slice(0, 4), x: x(ceilingPoint.month), priority: 3 }] : []),
  ]) : [];
  const ages = ready ? place([
    { key: 'start', text: `Age ${startAge}`, x: x(first.month), priority: 1 },
    { key: 'end', text: `Age ${endAge}`, x: x(lastPoint.month), priority: 2 },
    ...(ceilingPoint && ceiling ? [{ key: 'ceiling', text: `Age ${ceiling.age}`, x: x(ceilingPoint.month), priority: 3 }] : []),
  ]) : [];
  const tone = (key: string) => (key === 'ceiling' ? theme.ink2 : theme.ink3);

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height, alignSelf: 'stretch' }}>
      {ready ? (
        <Svg width={width} height={height} accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
          <Path d={area} fill={theme.primary} fillOpacity={0.1} />
          <Line x1={0} x2={width} y1={base} y2={base} stroke={theme.line} strokeWidth={1} />
          {ceilingPoint ? (
            <Line x1={x(ceilingPoint.month)} x2={x(ceilingPoint.month)} y1={pad.top - 4} y2={base} stroke={theme.ink3} strokeWidth={1} strokeDasharray="3 3" />
          ) : null}
          <Path d={line} stroke={theme.primary} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <Circle cx={x(first.month)} cy={y(first.value)} r={4} fill={theme.primary} stroke={theme.surface} strokeWidth={2} />
          <Circle cx={x(lastPoint.month)} cy={y(lastPoint.value)} r={4} fill={theme.primary} stroke={theme.surface} strokeWidth={2} />
          {ceilingPoint ? (
            <Circle cx={x(ceilingPoint.month)} cy={y(ceilingPoint.value)} r={5} fill={theme.surface} stroke={theme.primary} strokeWidth={2} />
          ) : null}
          {ages.map((label) => (
            <SvgText key={`age-${label.key}`} x={label.center} y={pad.top - 10} fontSize={11} fontFamily={fonts.body.medium} fill={tone(label.key)} textAnchor="middle">
              {label.text}
            </SvgText>
          ))}
          {years.map((label) => (
            <SvgText key={`year-${label.key}`} x={label.center} y={height - 6} fontSize={11} fontFamily={label.key === 'ceiling' ? fonts.body.medium : fonts.body.regular} fill={tone(label.key)} textAnchor="middle">
              {label.text}
            </SvgText>
          ))}
        </Svg>
      ) : null}
    </View>
  );
}
