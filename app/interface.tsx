import type { ReactNode } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text } from 'react-native';

export const colors = {
  screen: '#0d1318',
  panel: '#171f27',
  border: '#2c3b44',
  text: '#f5f7fa',
  muted: '#a1afb9',
  green: '#7de7bc',
  red: '#ff919a',
};

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 20 },
  title: { color: colors.text, fontSize: 32, fontWeight: '700' },
  heading: { color: colors.text, fontSize: 20, fontWeight: '700' },
  label: { color: colors.text, fontSize: 15, fontWeight: '600' },
  body: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  detail: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  price: { color: colors.text, fontSize: 21, fontWeight: '700', fontVariant: ['tabular-nums'] },
  error: { color: colors.red, fontSize: 15, lineHeight: 21 },
  section: { backgroundColor: colors.panel, borderRadius: 12, padding: 14, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fill: { flex: 1 },
  input: {
    minHeight: 46,
    color: colors.text,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 16,
  },
});

const button = StyleSheet.create({
  base: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#243c33',
  },
  active: { backgroundColor: colors.green },
  disabled: { opacity: 0.55 },
  text: { color: '#acf0d3', fontSize: 14, fontWeight: '700', textAlign: 'center' },
  activeText: { color: '#0d211a' },
});

export function Action({ label, onPress, disabled, primary, selected }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  selected?: boolean;
}) {
  const active = primary || selected;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={[button.base, active && button.active, disabled && button.disabled]}
    >
      <Text style={[button.text, active && button.activeText]}>{label}</Text>
    </Pressable>
  );
}

export function Message({ children, error }: { children: ReactNode; error?: boolean }) {
  return <Text accessibilityLiveRegion="polite" style={error ? ui.error : ui.body}>{children}</Text>;
}

export function WatchlistIcon({ color, size, filled = false }: { color: string; size: number; filled?: boolean }) {
  return (
    <Image
      source={filled ? require('./assets/tab-icons/watchlist-active.png') : require('./assets/tab-icons/watchlist.png')}
      fadeDuration={0}
      accessible={false}
      importantForAccessibility="no"
      style={{ width: size, height: size, tintColor: color }}
    />
  );
}

export function Attribution({ source, compact }: { source: string; compact?: boolean }) {
  const onchain = source.includes('GeckoTerminal');
  return (
    <Text
      accessibilityRole="link"
      onPress={() => {
        Linking.openURL(onchain ? 'https://www.geckoterminal.com' : 'https://www.coingecko.com').catch(() => undefined);
      }}
      style={ui.detail}
    >
      {compact ? (onchain ? 'GeckoTerminal' : 'CoinGecko') :
        onchain ? 'Market data by GeckoTerminal (CoinGecko)' : 'Market data by CoinGecko'}
    </Text>
  );
}

export const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 });
export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.';
