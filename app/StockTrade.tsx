import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Stock } from './api';
import { colors, ui, WatchlistIcon } from './interface';
import { Popup } from './Popup';
import { StockLogo } from './StockLogo';
import type { TradeSide } from './Trade';

export const tradeLabels = { buy: 'Buy', sell: 'Sell' } as const;

export function TradeBar({ disabled, onTrade }: { disabled: boolean; onTrade: (side: TradeSide) => void }) {
  return (
    <View style={styles.bar}>
      {(['buy', 'sell'] as const).map(side => (
        <Pressable
          key={side}
          accessibilityRole="button"
          accessibilityLabel={tradeLabels[side]}
          disabled={disabled}
          onPress={() => onTrade(side)}
          style={({ pressed }) => [styles.tradeButton, side === 'sell' && styles.sellButton, (pressed || disabled) && styles.dimmed]}
        >
          <Text style={[styles.tradeText, side === 'sell' && styles.sellText]}>{tradeLabels[side]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function StockSheet({ title, subtitle, closeLabel, quickStock, tradeLayout, disabled, onClose, children }: {
  title: string;
  subtitle: string;
  closeLabel: string;
  quickStock?: Stock;
  tradeLayout?: boolean;
  disabled?: boolean;
  onClose: () => void | false;
  children: (dismiss: () => void) => ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const horizontalInset = quickStock ? 16 : 12;
  return (
    <Popup
      closeDisabled={disabled}
      onClose={onClose}
      placement="bottom"
      panelStyle={[styles.sheetFrame, {
        marginBottom: Math.max(insets.bottom, 8),
        marginLeft: insets.left + horizontalInset,
        marginRight: insets.right + horizontalInset,
      }]}
    >
      {dismiss => (
        <View onAccessibilityEscape={dismiss} style={[styles.sheet, quickStock && styles.quickSheet]}>
          <View style={[styles.sheetHeader, quickStock && styles.quickHeader]}>
            {quickStock && <StockLogo stock={quickStock} large />}
            <View style={ui.fill}>
              <Text accessibilityRole="header" style={[ui.heading, quickStock && styles.quickTitle]}>{title}</Text>
              <Text numberOfLines={quickStock ? 2 : undefined} style={ui.detail}>{subtitle}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
              onPress={dismiss}
              disabled={disabled}
              style={({ pressed }) => [styles.close, quickStock && styles.quickClose, pressed && styles.dimmed]}
            >
              <Text allowFontScaling={false} style={[styles.closeText, quickStock && styles.quickCloseText]}>×</Text>
            </Pressable>
          </View>
          {quickStock && <View style={styles.quickDivider} />}
          {tradeLayout ? children(dismiss) : <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={quickStock ? styles.quickContent : styles.sheetContent}
          >
            {children(dismiss)}
          </ScrollView>}
        </View>
      )}
    </Popup>
  );
}

export function StockQuickActions({ saved, busy, watchlistReady, onSave, onBuy }: {
  saved: boolean;
  busy: boolean;
  watchlistReady: boolean;
  onSave: () => void;
  onBuy?: () => void;
}) {
  const saveLabel = saved ? 'Remove from Watchlist' : 'Add to Watchlist';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saveLabel}
        disabled={busy || !watchlistReady}
        onPress={onSave}
        style={({ pressed }) => [styles.quickRow, pressed && styles.quickRowPressed, (busy || !watchlistReady) && styles.dimmed]}
      >
        <View style={styles.quickIcon}>
          <WatchlistIcon color={saved ? colors.green : colors.muted} size={22} filled={saved} />
        </View>
        <Text style={styles.quickLabel}>{saveLabel}</Text>
      </Pressable>
      {onBuy && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quick Buy"
          accessibilityHint="Opens the purchase form"
          disabled={busy}
          onPress={onBuy}
          style={({ pressed }) => [styles.quickRow, pressed && styles.quickRowPressed, busy && styles.dimmed]}
        >
          <View style={styles.quickIcon}>
            <Text accessible={false} importantForAccessibility="no" allowFontScaling={false} style={styles.quickArrow}>↗</Text>
          </View>
          <Text style={[styles.quickLabel, styles.quickBuyText]}>Quick Buy</Text>
        </Pressable>
      )}
    </>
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
  quickSheet: { backgroundColor: '#18242c', borderWidth: StyleSheet.hairlineWidth },
  quickHeader: { paddingLeft: 16, paddingRight: 8, paddingTop: 12, paddingBottom: 12, gap: 12 },
  quickTitle: { fontSize: 18 },
  quickClose: { backgroundColor: 'transparent' },
  quickCloseText: {
    width: 28, height: 28, borderRadius: 14, overflow: 'hidden', textAlign: 'center', textAlignVertical: 'center',
    color: colors.muted, backgroundColor: '#24333d', fontSize: 20, lineHeight: 27, includeFontPadding: false,
  },
  quickDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: 16, backgroundColor: colors.border },
  quickContent: { paddingHorizontal: 8, paddingVertical: 4 },
  quickRow: { ...ui.row, minHeight: 50, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 8, gap: 12 },
  quickRowPressed: { backgroundColor: '#24343e' },
  quickIcon: { width: 32, alignItems: 'center', justifyContent: 'center' },
  quickArrow: { color: colors.green, fontSize: 22, lineHeight: 24, includeFontPadding: false },
  quickLabel: { ...ui.label, flexShrink: 1, fontSize: 16 },
  quickBuyText: { color: colors.green },
});
