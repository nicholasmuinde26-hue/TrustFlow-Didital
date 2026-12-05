import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { formatKes, themedSheet } from './ui';
import { ThemeTokens } from '../theme/tokens';

// VeriCircle design-system primitives. All colors resolve through the
// `colors` proxy at render time, so these work in light and dark themes.
// Hardcoded palette values match the design mockups.

export const RADIUS = { sm: 12, md: 16, lg: 20, xl: 26 } as const;
export const INK = '#0A3F22';
export const MUTED = '#4F6455';
export const BRAND = '#0F7A2A';
export const BRAND_STRONG = '#0A3F22';
export const PAGE_BG = '#F3F9F4';
export const CHIP_GREEN = '#DDF1E1';
export const CHIP_TEAL = '#D9F3EF';
export const CHIP_AMBER = '#FDEBD3';
export const CHIP_RED = '#FBE3DC';
export const INK_ON_LIGHT = '#0F6B26';

const cardShadow: ViewStyle = {
  shadowColor: BRAND_STRONG, shadowOpacity: 0.07, shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 }, elevation: 2,
};

/** Tabular, mask-aware amount. `hidden` shows bullets regardless of value. */
export function AmountText({ value, hidden, style, masked = '••••••' }: {
  value: number | string; hidden?: boolean; style?: TextStyle; masked?: string;
}) {
  const text = hidden ? masked : typeof value === 'number' ? formatKes(value) : value;
  return (
    <Text style={[{ fontVariant: ['tabular-nums'], color: INK }, style]} numberOfLines={1}>
      {text}
    </Text>
  );
}

/** Uppercase letterspaced section label with optional trailing action. */
export function SectionHeader({ title, action, onAction }: {
  title: string; action?: string; onAction?: () => void;
}) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionLabel}>{title.toUpperCase()}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button" accessibilityLabel={action}>
          <Text style={styles.sectionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export type ChipTone = 'green' | 'teal' | 'amber' | 'red';
export const CHIP_TONES: Record<ChipTone, { bg: string; fg: string }> = {
  green: { bg: CHIP_GREEN, fg: INK_ON_LIGHT },
  teal: { bg: CHIP_TEAL, fg: '#0B6B63' },
  amber: { bg: CHIP_AMBER, fg: '#9A4A0B' },
  red: { bg: CHIP_RED, fg: '#A3330F' },
};

export function IconChip({ icon, tone = 'green', size = 20 }: {
  icon: keyof typeof Ionicons.glyphMap; tone?: ChipTone; size?: number;
}) {
  const t = CHIP_TONES[tone];
  return (
    <View style={[styles.chip, { backgroundColor: t.bg }]}>
      <Ionicons name={icon} size={size} color={t.fg} />
    </View>
  );
}

export type ListRowProps = {
  icon?: keyof typeof Ionicons.glyphMap;
  tone?: ChipTone;
  title: string;
  subtitle?: string;
  trailing?: React.ReactNode;
  onPress?: () => void;
  danger?: boolean;
};

/** One row inside a ListGroup — chip icon, title/subtitle, trailing slot. */
export function ListRow({ icon, tone = 'green', title, subtitle, trailing, onPress, danger }: ListRowProps) {
  const body = (
    <>
      {icon ? <IconChip icon={icon} tone={danger ? 'red' : tone} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.rowTitle, danger && { color: CHIP_TONES.red.fg }]} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.rowSub} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {trailing ?? (onPress ? <Ionicons name="chevron-forward" size={16} color={MUTED} /> : null)}
    </>
  );
  const rowStyle = [styles.row, danger && { backgroundColor: `${CHIP_RED}55` }];
  return onPress ? (
    <Pressable style={({ pressed }) => [...rowStyle, pressed && { backgroundColor: PAGE_BG }]} onPress={onPress} accessibilityRole="button" accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}>
      {body}
    </Pressable>
  ) : (
    <View style={rowStyle}>{body}</View>
  );
}

/** White rounded card that stacks ListRows with hairline dividers. */
export function ListGroup({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[styles.group, style]}>
      {rows.map((child, i) => (
        <React.Fragment key={i}>
          {i > 0 ? <View style={styles.divider} /> : null}
          {child}
        </React.Fragment>
      ))}
    </View>
  );
}

export type ServiceTileProps = {
  icon: keyof typeof Ionicons.glyphMap;
  tone?: ChipTone;
  label: string;
  onPress?: () => void;
  wide?: boolean;
  trailing?: React.ReactNode;
};

/** 3-column service tile (or full-width row when `wide`). */
export function ServiceTile({ icon, tone = 'green', label, onPress, wide, trailing }: ServiceTileProps) {
  return (
    <Pressable
      style={({ pressed }) => [
        wide ? styles.tileWide : styles.tile,
        cardShadow,
        pressed && { opacity: 0.75 },
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <IconChip icon={icon} tone={tone} />
      <Text style={[styles.tileLabel, wide && { flex: 1, textAlign: 'left' }]} numberOfLines={2}>{label}</Text>
      {trailing ?? (wide && onPress ? <Ionicons name="chevron-forward" size={16} color={MUTED} /> : null)}
    </Pressable>
  );
}

/** Pill segmented control — white track, solid green active segment. */
export function SegmentedControl<T extends string>({ options, value, onChange }: {
  options: { key: T; label: string; icon?: keyof typeof Ionicons.glyphMap; badge?: number }[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <View style={[styles.segTrack, cardShadow]}>
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <Pressable
            key={opt.key}
            style={[styles.segBtn, active && styles.segBtnActive]}
            onPress={() => onChange(opt.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={opt.badge ? `${opt.label}, ${opt.badge}` : opt.label}
          >
            {opt.icon ? <Ionicons name={opt.icon} size={16} color={active ? '#fff' : MUTED} /> : null}
            <Text style={[styles.segText, active && { color: '#fff' }]} numberOfLines={1}>{opt.label}</Text>
            {opt.badge ? (
              <View style={[styles.segBadge, active && { backgroundColor: 'rgba(255,255,255,0.28)' }]}>
                <Text style={styles.segBadgeText}>{opt.badge > 99 ? '99+' : opt.badge}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Circular trust/progress ring — SVG arc, centered label. */
export function TrustRing({ value, size = 64, stroke = 6, trackColor = 'rgba(255,255,255,0.18)', fillColor = '#4ADE80', label, labelColor = '#fff', sublabel }: {
  value: number;                    // 0–100
  size?: number;
  stroke?: number;
  trackColor?: string;
  fillColor?: string;
  label?: string;
  labelColor?: string;
  sublabel?: string;
}) {
  const pct = Math.max(0, Math.min(100, value)) / 100;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <View
      style={{ width: size, alignItems: 'center' }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={sublabel ? `${sublabel}: ${Math.round(value)}%` : `${Math.round(value)}%`}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value) }}
    >
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={trackColor} strokeWidth={stroke} fill="none" />
          <Circle
            cx={size / 2} cy={size / 2} r={r}
            stroke={fillColor} strokeWidth={stroke} fill="none"
            strokeLinecap="round"
            strokeDasharray={`${c * pct} ${c}`}
          />
        </Svg>
        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: labelColor, fontSize: size * 0.22, fontWeight: '800' }}>{label ?? `${Math.round(value)}%`}</Text>
        </View>
      </View>
      {sublabel ? <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 10, fontWeight: '600', marginTop: 2 }}>{sublabel}</Text> : null}
    </View>
  );
}

export type SwipeAction = {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;      // icon + label color
  bg: string;         // action tile background
  onPress: () => void;
};

const SWIPE_ACTION_W = 64;
const SWIPE_OPEN_DX = -SWIPE_ACTION_W * 2;
const SWIPE_SNAP = -SWIPE_ACTION_W;

/** Swipe-left-to-reveal row. Actions sit behind the content on the right. */
export function SwipeRow({ children, actions, style }: {
  children: React.ReactNode;
  actions?: SwipeAction[];
  style?: ViewStyle;
}) {
  const [offset, setOffset] = useState(0);
  const offsetRef = useRef(0);
  const startX = useRef(0);
  const actionsWidth = (actions?.length ?? 0) * SWIPE_ACTION_W;

  const setOff = (v: number) => { offsetRef.current = v; setOffset(v); };

  // PanResponder handlers only touch refs inside gesture callbacks — never
  // during render — so the refs rule doesn't apply to this block.
  /* eslint-disable react-hooks/refs */
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) =>
          actionsWidth > 0 && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderGrant: () => { startX.current = offsetRef.current; },
        onPanResponderMove: (_e, g) => {
          const next = Math.min(0, Math.max(-actionsWidth, startX.current + g.dx));
          setOff(next);
        },
        onPanResponderRelease: (_e, g) => {
          const shouldOpen = g.dx < -24 || offsetRef.current < SWIPE_SNAP / 2;
          setOff(shouldOpen && actionsWidth > 0 ? SWIPE_OPEN_DX : 0);
        },
        onPanResponderTerminate: () => setOff(0),
      }),
    [actionsWidth]
  );
  /* eslint-enable react-hooks/refs */

  if (!actions?.length) return <View style={style}>{children}</View>;

  return (
    <View style={[{ overflow: 'hidden', borderRadius: RADIUS.lg }, style]} {...pan.panHandlers}>
      {/* Action tiles revealed behind the foreground */}
      <View style={[styles.swipeActions, { width: actionsWidth }]}>
        {actions.map((a) => (
          <Pressable
            key={a.key}
            style={[styles.swipeAction, { backgroundColor: a.bg }]}
            onPress={() => { setOff(0); a.onPress(); }}
            accessibilityRole="button"
            accessibilityLabel={a.label}
          >
            <Ionicons name={a.icon} size={20} color={a.color} />
            <Text style={[styles.swipeActionText, { color: a.color }]}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ transform: [{ translateX: offset }] }}>
        {children}
      </View>
    </View>
  );
}

export type StatItem = { label: string; value: string; onPress?: () => void };

/** Overlapping white stats tray that sits on the bottom edge of a hero. */
export function StatTray({ stats, style }: { stats: StatItem[]; style?: ViewStyle }) {
  return (
    <View style={[styles.tray, style]}>
      {stats.map((s, i) => (
        <React.Fragment key={s.label}>
          {i > 0 ? <View style={styles.trayDivider} /> : null}
          <Pressable
            style={styles.trayStat}
            onPress={s.onPress}
            disabled={!s.onPress}
            accessibilityRole={s.onPress ? 'button' : undefined}
            accessibilityLabel={`${s.label}, ${s.value}`}
          >
            <Text style={styles.trayLabel}>{s.label.toUpperCase()}</Text>
            <Text style={styles.trayValue} numberOfLines={1}>{s.value}</Text>
          </Pressable>
        </React.Fragment>
      ))}
    </View>
  );
}

/** Dark-green hero banner — icon tile, letterspaced label, big value,
 *  optional right slot (trust ring / eye toggle) and action row. */
export function BalanceHero({ icon, label, children, right, actions, style }: {
  icon?: keyof typeof Ionicons.glyphMap;
  label?: string;
  children: React.ReactNode;   // the big balance/amount node
  right?: React.ReactNode;
  actions?: React.ReactNode;   // glass-button row inside the banner
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.hero, style]}>
      <View style={styles.heroRow}>
        {icon ? (
          <View style={styles.heroIcon}>
            <Ionicons name={icon} size={22} color="#fff" />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          {label ? <Text style={styles.heroLabel}>{label.toUpperCase()}</Text> : null}
          {children}
        </View>
        {right}
      </View>
      {actions ? <View style={styles.heroActions}>{actions}</View> : null}
    </View>
  );
}

/** Frosted glass button used inside BalanceHero action rows. */
export function GlassButton({ icon, label, onPress, flex }: {
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress?: () => void;
  flex?: number;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.glassBtn, { flex: flex ?? 1 }, pressed && { opacity: 0.8 }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {icon ? <Ionicons name={icon} size={16} color="#fff" /> : null}
      <Text style={styles.glassBtnText}>{label}</Text>
    </Pressable>
  );
}

/** Small status pill — 'active' | 'pending' | 'overdue' | custom tone. */
export function StatusPill({ label, tone = 'green' }: { label: string; tone?: ChipTone }) {
  const t = CHIP_TONES[tone];
  return (
    <View
      style={[styles.pill, { backgroundColor: t.bg }]}
      accessible
      accessibilityLabel={label}
    >
      <Text style={[styles.pillText, { color: t.fg }]}>{label.toUpperCase()}</Text>
    </View>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  sectionRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 4, marginBottom: 8,
  },
  sectionLabel: {
    color: MUTED, fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase',
  },
  sectionAction: { color: BRAND, fontSize: 12, fontWeight: '800' },
  chip: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  group: { backgroundColor: c.white, borderRadius: RADIUS.lg, overflow: 'hidden', ...cardShadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, minHeight: 64 },
  rowTitle: { color: INK, fontSize: 15, fontWeight: '700' },
  rowSub: { color: MUTED, fontSize: 13, marginTop: 1 },
  divider: { height: 1, backgroundColor: '#E8F0EA', marginLeft: 70 },
  tile: {
    flexGrow: 1, flexBasis: '30%', alignItems: 'center', gap: 8,
    backgroundColor: c.white, borderRadius: RADIUS.lg,
    paddingVertical: 14, paddingHorizontal: 6, minHeight: 96, ...cardShadow,
  },
  tileWide: {
    flexGrow: 1, flexBasis: '100%', flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.white, borderRadius: RADIUS.lg,
    paddingVertical: 12, paddingHorizontal: 14, ...cardShadow,
  },
  tileLabel: { color: INK, fontSize: 12, fontWeight: '600', textAlign: 'center', lineHeight: 15 },
  segTrack: {
    flexDirection: 'row', backgroundColor: c.white, borderRadius: RADIUS.lg,
    padding: 5, gap: 4,
  },
  segBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 5, borderRadius: 15, paddingVertical: 10, minHeight: 44,
  },
  segBtnActive: { backgroundColor: '#0F7A2A' },
  segText: { color: MUTED, fontSize: 13, fontWeight: '600' },
  segBadge: {
    backgroundColor: '#A3330F', borderRadius: 20, minWidth: 18, height: 18,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, marginLeft: 2,
  },
  segBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  pill: { borderRadius: 10, paddingVertical: 4, paddingHorizontal: 8, alignSelf: 'flex-start' },
  pillText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  swipeActions: {
    position: 'absolute', right: 0, top: 0, bottom: 0,
    flexDirection: 'row',
  },
  swipeAction: {
    width: SWIPE_ACTION_W, alignItems: 'center', justifyContent: 'center', gap: 4,
  },
  swipeActionText: { fontSize: 10, fontWeight: '800' },
  tray: {
    marginTop: -30, marginHorizontal: 10,
    backgroundColor: c.white, borderRadius: RADIUS.lg,
    paddingVertical: 12, paddingHorizontal: 6,
    flexDirection: 'row',
    shadowColor: BRAND_STRONG, shadowOpacity: 0.14, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 4,
  },
  trayStat: { flex: 1, paddingHorizontal: 10 },
  trayDivider: { width: 1, backgroundColor: '#E1EDE3' },
  trayLabel: {
    color: MUTED, fontSize: 10, fontWeight: '600', letterSpacing: 0.6,
    textTransform: 'uppercase', marginBottom: 2,
  },
  trayValue: { color: INK, fontSize: 15, fontWeight: '700' },
  hero: {
    backgroundColor: BRAND_STRONG, borderRadius: RADIUS.xl,
    paddingHorizontal: 18, paddingTop: 18, paddingBottom: 46,
    overflow: 'hidden',
  },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroIcon: {
    width: 46, height: 46, borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center', justifyContent: 'center',
  },
  heroLabel: {
    color: '#B7DCC0', fontSize: 11, fontWeight: '600', letterSpacing: 1.2,
  },
  heroActions: { flexDirection: 'row', gap: 8, marginTop: 16 },
  glassBtn: {
    height: 44, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.14)',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  glassBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
}));
