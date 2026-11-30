import React, { useMemo } from 'react';
import { ActivityIndicator, Platform, Pressable, StatusBar, StyleSheet, Text, TextInput, View, ViewProps, TextInputProps } from 'react-native';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import OfflineBanner from './OfflineBanner';
import { darkTokens, lightTokens, ThemeTokens } from '../theme/tokens';
import { useTheme, getActiveScheme } from '../theme/useTheme';

function currentTokens(): ThemeTokens {
  return getActiveScheme() === 'dark' ? darkTokens : lightTokens;
}

// Canonical palette lives in src/theme/tokens.ts (mirrors web variables.css).
// `colors` is a LIVE proxy: property reads resolve against the active scheme
// at access time (i.e. during render). Screens re-render on scheme change via
// Screen's useTheme() subscription, so inline `colors.x` usages theme
// themselves. StyleSheet.create blocks freeze values at module load, so
// stylesheets should be built with themedSheet() instead (see below).
export const colors: ThemeTokens = new Proxy({} as ThemeTokens, {
  get: (_target, key) => currentTokens()[key as keyof ThemeTokens],
});

/**
 * Wrap a stylesheet factory so it resolves against the active color scheme.
 * The factory runs once per scheme and the result is cached:
 *
 *   const styles = themedSheet((c) => StyleSheet.create({
 *     title: { color: c.ink },
 *   }));
 *
 * Accessing `styles.title` during render returns the correctly themed style.
 */
export function themedSheet<T extends Record<string, any>>(
  factory: (c: ThemeTokens) => T,
): T {
  const cache = new Map<'light' | 'dark', T>();
  return new Proxy({} as T, {
    get: (_target, key) => {
      const scheme = getActiveScheme();
      let value = cache.get(scheme);
      if (!value) {
        value = factory(scheme === 'dark' ? darkTokens : lightTokens);
        cache.set(scheme, value);
      }
      return value[key as keyof T];
    },
  });
}

/** Active palette for the current color scheme. */
export function useAppColors(): ThemeTokens {
  return useTheme().colors;
}

/**
 * Build a stylesheet from the active palette. Usage:
 *   const makeStyles = (c: ThemeTokens) => StyleSheet.create({ ... });
 *   const styles = useThemedStyles(makeStyles);
 */
export function useThemedStyles<T>(factory: (c: ThemeTokens) => T): T {
  const { colors } = useTheme();
  return useMemo(() => factory(colors), [colors, factory]);
}

export function Screen({ children, style, padBottom = true, ...props }: ViewProps & { padBottom?: boolean }) {
  const insets = useSafeAreaInsets();
  const { scheme, colors } = useTheme();
  const androidTop = (StatusBar.currentHeight || 28) + 12;
  const topPadding = Platform.OS === 'android'
    ? Math.max(insets.top, androidTop)
    : Math.max(insets.top, 16);

  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: topPadding,
          // Bottom safe-area inset keeps the last content (buttons, lists)
          // clear of the gesture/nav bar. Screens living under the tab
          // navigator opt out - the tab bar already consumes that inset.
          paddingBottom: padBottom ? insets.bottom : 0,
          backgroundColor: colors.paper,
        },
        style,
      ]}
      {...props}
    >
      <ExpoStatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <OfflineBanner />
      {children}
    </View>
  );
}
export function Title({ children, eyebrow }: { children: React.ReactNode; eyebrow?: string }) {
  const styles = useThemedStyles(makeTitleStyles);
  return <View style={styles.titleWrap}>{eyebrow ? <Text style={styles.eyebrow}>{eyebrow.toUpperCase()}</Text> : null}<Text style={styles.title}>{children}</Text></View>;
}
export function Card({ children, style, ...props }: ViewProps) {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.white, borderColor: colors.line }, style]} {...props}>{children}</View>;
}
export function PrimaryButton({ title, onPress, disabled, loading }: { title: string; onPress: () => void; disabled?: boolean; loading?: boolean }) {
  const { scheme, colors } = useTheme();
  return <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || loading} style={({ pressed }) => [styles.button, { backgroundColor: colors.green }, (disabled || loading) && styles.buttonDisabled, pressed && styles.pressed]}>{loading ? <ActivityIndicator color={scheme === 'dark' ? '#0d1917' : 'white'} /> : <Text style={[styles.buttonText, { color: buttonTextColor(colors) }]}>{title}</Text>}</Pressable>;
}
function buttonTextColor(c: ThemeTokens): string {
  // Dark palette's `green` is a light mint — dark text reads better on it.
  return c.green === lightTokens.green ? '#ffffff' : '#0d1917';
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const styles = useThemedStyles(makeFieldStyles);
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput placeholderTextColor="#98a8a0" style={styles.input} autoCapitalize="none" {...props} /></View>;
}
export function Row({ children, style }: ViewProps) { return <View style={[styles.row, style]}>{children}</View>; }
export function Label({ children, style }: { children: React.ReactNode; style?: any }) {
  const styles = useThemedStyles(makeLabelStyles);
  return <Text style={[styles.label, style]}>{children}</Text>;
}
export function Value({ children, style }: { children: React.ReactNode; style?: any }) {
  const styles = useThemedStyles(makeValueStyles);
  return <Text style={[styles.value, style]}>{children}</Text>;
}
export function formatKes(value: unknown) { const number = Number(value || 0); return `KES ${number.toLocaleString('en-KE', { maximumFractionDigits: 0 })}`; }

// ── Themed style factories ────────────────────────────────────────────────────

const makeTitleStyles = (c: ThemeTokens) => StyleSheet.create({
  titleWrap: { gap: 5 },
  eyebrow: { color: c.green, fontWeight: '800', letterSpacing: 1.4, fontSize: 12 },
  title: { color: c.ink, fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
});

const makeFieldStyles = (c: ThemeTokens) => StyleSheet.create({
  field: { gap: 8 },
  label: { color: c.muted, fontSize: 14, fontWeight: '700' },
  input: { minHeight: 54, borderWidth: 1, borderColor: c.line, borderRadius: 14, paddingHorizontal: 15, backgroundColor: c.white, color: c.ink, fontSize: 16 },
});

const makeLabelStyles = (c: ThemeTokens) => StyleSheet.create({
  label: { color: c.muted, fontSize: 14, fontWeight: '700' },
});

const makeValueStyles = (c: ThemeTokens) => StyleSheet.create({
  value: { color: c.ink, fontSize: 17, fontWeight: '800' },
});

// Static styles that have no themed values stay here; anything referencing
// the palette lives in a factory above.
const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20, paddingTop: 18, gap: 18 },
  card: { borderRadius: 22, padding: 18, borderWidth: 1, gap: 12 },
  button: { minHeight: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 }, buttonDisabled: { opacity: 0.55 },
  pressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  buttonText: { fontSize: 16, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  label: { fontSize: 14, fontWeight: '700' },
  value: { fontSize: 17, fontWeight: '800' },
});
