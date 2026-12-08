import { useState, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { AlertInput, PriceAlert, Stock } from './api';
import { Action, colors, Message, ui, usd } from './interface';
import { Popup } from './Popup';

export function AddAlertIcon({ color }: { color: string }) {
  return (
    <View aria-hidden style={styles.addBell}>
      <Image source={require('./assets/tab-icons/alerts.png')} fadeDuration={0} style={[styles.addBellImage, { tintColor: color }]} />
      <View style={styles.addBadge}>
        <View style={[styles.addStroke, { backgroundColor: color }]} />
        <View style={[styles.addStroke, styles.addVertical, { backgroundColor: color }]} />
      </View>
    </View>
  );
}

function AlertForm({ mint, pending, ready, onCreate }: {
  mint: string;
  pending: boolean;
  ready: boolean;
  onCreate: (input: AlertInput) => void;
}) {
  const [direction, setDirection] = useState<AlertInput['direction']>('above');
  const [threshold, setThreshold] = useState('');
  const value = Number(threshold.trim().replace(',', '.'));
  const valid = /^\d+(?:[.,]\d+)?$/.test(threshold.trim()) && value > 0 && value <= 10000000;
  return (
    <View style={styles.form}>
      <View style={ui.row}>
        <Action label="Above" selected={direction === 'above'} disabled={pending} onPress={() => setDirection('above')} />
        <Action label="Below" selected={direction === 'below'} disabled={pending} onPress={() => setDirection('below')} />
      </View>
      <TextInput
        accessibilityLabel="Price threshold in USD"
        placeholder="Price threshold in USD"
        placeholderTextColor={colors.muted}
        keyboardType="decimal-pad"
        editable={!pending}
        value={threshold}
        onChangeText={setThreshold}
        style={ui.input}
      />
      <Action primary label={pending ? 'Creating alert…' : 'Create alert'} disabled={pending || !ready || !valid}
        onPress={() => onCreate({ mint, direction, threshold: value })} />
    </View>
  );
}

export function StockAlertPopup({ stock, pending, ready, notice, onCreate, onClose }: {
  stock: Stock;
  pending: boolean;
  ready: boolean;
  notice: ReactNode;
  onCreate: (input: AlertInput) => void;
  onClose: () => void;
}) {
  return (
    <Popup closeDisabled={pending} onClose={onClose} panelStyle={styles.popup}>
      {dismiss => (
        <>
          <View style={ui.between} onAccessibilityEscape={dismiss}>
            <Text accessibilityRole="header" style={[ui.heading, ui.fill]}>New price alert</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close price alert" disabled={pending} onPress={dismiss}
              style={({ pressed }) => [styles.close, (pending || pressed) && styles.disabled]}>
              <Text allowFontScaling={false} style={styles.closeText}>×</Text>
            </Pressable>
          </View>
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
            <View>
              <Text style={ui.label}>{stock.ticker}</Text>
              <Text style={ui.detail} numberOfLines={2}>{stock.name}{stock.issuer ? ' · ' + stock.issuer : ''}</Text>
            </View>
            {notice}
            <AlertForm key={stock.mint} mint={stock.mint} pending={pending} ready={ready} onCreate={onCreate} />
          </ScrollView>
        </>
      )}
    </Popup>
  );
}

export function AlertList({ alerts, stocks, pending, onOpen, onDelete }: {
  alerts: PriceAlert[];
  stocks: Stock[];
  pending: boolean;
  onOpen: (mint: string) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <View style={ui.section}>
      <Text accessibilityRole="header" style={ui.heading}>Price alerts</Text>
      {!alerts.length && <Message>No price alerts. Open a stock to create one.</Message>}
      {alerts.map(alert => {
        const stock = stocks.find(item => item.mint === alert.mint);
        return (
          <View key={alert.id} style={ui.between}>
            <View style={ui.fill}>
              <Text
                accessibilityRole={stock ? 'button' : undefined}
                onPress={stock ? () => onOpen(alert.mint) : undefined}
                style={ui.label}
              >
                {stock?.ticker ?? alert.mint.slice(0, 8)} {alert.direction} {usd.format(alert.threshold)}
              </Text>
              <Text style={ui.detail}>{alert.triggeredAt ? 'Triggered' : 'Active'}</Text>
            </View>
            <Action label="Remove" disabled={pending} onPress={() => onDelete(alert.id)} />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  addBell: { width: 26, height: 26, justifyContent: 'center' },
  addBellImage: { width: 23, height: 23 },
  addBadge: { position: 'absolute', top: 0, right: 0, width: 12, height: 12, borderRadius: 6,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panel },
  addStroke: { width: 9, height: 1.5, borderRadius: 1 },
  addVertical: { position: 'absolute', transform: [{ rotate: '90deg' }] },
  disabled: { opacity: 0.48 },
  popup: { ...ui.section, width: '92%', maxWidth: 344, maxHeight: '90%', alignSelf: 'center', borderRadius: 22,
    borderWidth: 1, borderColor: colors.border },
  form: { gap: 12 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.screen },
  closeText: { color: colors.text, fontSize: 24, lineHeight: 28 },
});
