import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, ui } from './interface';
import { Popup } from './Popup';
import type { TradeSide } from './Trade';

const sides = { buy: 'Buy', sell: 'Sell' } as const;

export function TradeBar({ disabled, onTrade }: { disabled: boolean; onTrade: (side: TradeSide) => void }) {
  return (
    <View style={styles.bar}>
      {(['buy', 'sell'] as const).map(side => (
        <Pressable
          key={side}
          accessibilityRole="button"
          accessibilityLabel={sides[side]}
          disabled={disabled}
          onPress={() => onTrade(side)}
          style={({ pressed }) => [styles.tradeButton, side === 'sell' && styles.sellButton, (pressed || disabled) && styles.dimmed]}
        >
          <Text style={[styles.tradeText, side === 'sell' && styles.sellText]}>{sides[side]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function TradeSheet({ side, ticker, tradeLayout, disabled, onClose, children }: {
  side: TradeSide;
  ticker: string;
  tradeLayout?: boolean;
  disabled: boolean;
  onClose: () => void | false;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Popup closeDisabled={disabled} onClose={onClose} placement="bottom" panelStyle={[styles.sheetFrame, {
      marginBottom: Math.max(insets.bottom, 8),
      marginLeft: insets.left + 12,
      marginRight: insets.right + 12,
    }]}>
      {dismiss => (
        <View onAccessibilityEscape={dismiss} style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <View style={ui.fill}>
              <Text accessibilityRole="header" style={ui.heading}>{sides[side]} {ticker}</Text>
              <Text style={ui.detail}>Swap with Jupiter</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close trade" onPress={dismiss} disabled={disabled} style={styles.close}>
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </View>
          {tradeLayout ? children : (
            <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
              {children}
            </ScrollView>
          )}
        </View>
      )}
    </Popup>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, backgroundColor: '#111a21', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  tradeButton: { flex: 1, minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.green, borderWidth: 1, borderColor: colors.green },
  sellButton: { backgroundColor: '#3b2630', borderColor: '#65404e' },
  tradeText: { color: '#0d211a', fontSize: 16, fontWeight: '800' },
  sellText: { color: colors.red },
  dimmed: { opacity: 0.6 },
  sheetFrame: { maxHeight: '90%' },
  sheet: { flexShrink: 1, backgroundColor: colors.screen, borderRadius: 24, borderColor: colors.border, borderWidth: 1, overflow: 'hidden' },
  sheetHeader: { ...ui.between, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  sheetContent: { gap: 10, paddingHorizontal: 16, paddingBottom: 12 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.panel },
  closeText: { color: colors.text, fontSize: 22 },
});
