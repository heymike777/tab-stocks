import { useMemo, useState, type ReactNode } from 'react';
import { FlatList, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import type { AlertInput, PriceAlert, Stock } from './api';
import { Action, colors, Message, ui, usd } from './interface';
import { defaultMarketFilters, displayStockName, filterStocks } from './MarketBoard';
import { Popup } from './Popup';
import { StockLogo } from './StockLogo';

const alertSections = ['Active', 'Triggered'] as const;
const triggerDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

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

export function AlertList({ alerts, stocks, pending, notice, onOpen, onDelete, onCreate }: {
  alerts?: PriceAlert[];
  stocks: Stock[];
  pending: boolean;
  notice: ReactNode;
  onOpen: (mint: string) => void;
  onDelete: (id: string) => void;
  onCreate: () => void;
}) {
  const [triggered, setTriggered] = useState(false);
  const visible = alerts?.filter(alert => Boolean(alert.triggeredAt) === triggered)
    .sort((a, b) => (b.triggeredAt ?? b.createdAt ?? 0) - (a.triggeredAt ?? a.createdAt ?? 0));
  const createDisabled = pending || !alerts || !stocks.length;
  return (
    <>
      <View style={ui.between}>
        <Text accessibilityRole="header" style={ui.title}>Alerts</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New alert"
          accessibilityState={{ disabled: createDisabled }}
          disabled={createDisabled}
          onPress={() => { setTriggered(false); onCreate(); }}
          style={({ pressed }) => [styles.create, createDisabled && styles.disabled, pressed && styles.createPressed]}
        >
          <View aria-hidden style={styles.plus}>
            <View style={styles.plusHorizontal} />
            <View style={styles.plusVertical} />
          </View>
        </Pressable>
      </View>
      {notice}
      {visible && (
        <View accessibilityRole="tablist" style={styles.segments}>
          {alertSections.map((section, index) => {
            const showTriggered = index === 1;
            const selected = triggered === showTriggered;
            return (
              <Pressable
                key={section}
                accessibilityRole="tab"
                accessibilityLabel={section}
                accessibilityState={{ selected }}
                onPress={() => setTriggered(showTriggered)}
                style={({ pressed }) => [styles.segment, selected && styles.selectedSegment, pressed && styles.segmentPressed]}
              >
                <Text style={[styles.segmentLabel, selected && styles.selectedLabel]}>{section}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {visible?.length === 0 && (
        <View style={[styles.surface, styles.empty]}>
          <View style={styles.emptyIcon}>
            <Image
              source={require('./assets/tab-icons/alerts.png')}
              accessible={false}
              style={styles.bell}
            />
          </View>
          <Text style={ui.label}>{triggered ? 'No triggered alerts' : 'No active alerts'}</Text>
          <Text style={styles.emptyBody}>
            {triggered ? 'Alerts appear here when a price reaches your target.' : 'Tap + to set a price target for a stock or ETF.'}
          </Text>
        </View>
      )}
      {visible?.map(alert => {
        const stock = stocks.find(item => item.mint === alert.mint);
        const ticker = stock?.ticker ?? alert.mint.slice(0, 8);
        const rule = alert.direction === 'above' ? 'At or above' : 'At or below';
        const price = usd.format(alert.threshold);
        return (
          <View key={alert.id} style={[styles.surface, styles.alert]}>
            <Pressable
              accessibilityRole={stock ? 'button' : undefined}
              disabled={!stock || pending}
              onPress={() => onOpen(alert.mint)}
              style={({ pressed }) => [styles.rule, pressed && styles.rulePressed]}
            >
              {stock ? <StockLogo stock={stock} large /> : (
                <View aria-hidden style={styles.fallbackLogo}>
                  <Text style={styles.fallbackLabel}>{ticker.slice(0, 2).toUpperCase()}</Text>
                </View>
              )}
              <View style={styles.ruleText}>
                <Text style={ui.label}>{ticker}</Text>
                <Text style={ui.detail}>{rule} <Text style={styles.target}>{price}</Text></Text>
                {Boolean(alert.triggeredAt) && <Text style={ui.detail}>{triggerDate.format(alert.triggeredAt)}</Text>}
              </View>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${ticker} alert`}
              accessibilityHint={`${rule} ${price}`}
              accessibilityState={{ disabled: pending }}
              disabled={pending}
              onPress={() => onDelete(alert.id)}
              style={({ pressed }) => [styles.remove, pending && styles.disabled, pressed && styles.removePressed]}
            >
              <View aria-hidden style={styles.trash}>
                <View style={styles.trashHandle} />
                <View style={styles.trashLid} />
                <View style={styles.trashBin} />
              </View>
            </Pressable>
          </View>
        );
      })}
    </>
  );
}

export function AlertComposer({ stocks, fixedStock, pending, ready, notice, onCreate, onClose }: {
  stocks: Stock[];
  fixedStock?: Stock;
  pending: boolean;
  ready: boolean;
  notice?: ReactNode;
  onCreate: (input: AlertInput) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [pickedStock, setPickedStock] = useState<Stock>();
  const stock = fixedStock ?? pickedStock;
  const { height } = useWindowDimensions();
  const results = useMemo(() => fixedStock ? [] : filterStocks(stocks, query, defaultMarketFilters), [fixedStock, stocks, query]);
  return (
    <Popup closeDisabled={pending} onClose={onClose} panelStyle={[styles.popup, fixedStock && styles.stockPopup]}>
      {dismiss => (
        <>
          <View style={ui.between} onAccessibilityEscape={dismiss}>
            <Text accessibilityRole="header" style={[ui.heading, ui.fill]}>New price alert</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close price alert" disabled={pending} onPress={dismiss}
              style={({ pressed }) => [styles.close, (pending || pressed) && styles.disabled]}>
              <Text allowFontScaling={false} style={styles.closeText}>×</Text>
            </Pressable>
          </View>
          {stock ? (
            <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
              <View style={ui.between}>
                <View style={ui.fill}>
                  <Text style={ui.label}>{stock.ticker}</Text>
                  <Text style={ui.detail} numberOfLines={2}>{displayStockName(stock)}{stock.issuer ? ' · ' + stock.issuer : ''}</Text>
                </View>
                {!fixedStock && <Action label="Change" disabled={pending} onPress={() => setPickedStock(undefined)} />}
              </View>
              {notice}
              <AlertForm key={stock.mint} mint={stock.mint} pending={pending} ready={ready} onCreate={onCreate} />
            </ScrollView>
          ) : (
            <>
              {notice}
              <TextInput
                accessibilityLabel="Search stocks for alert"
                placeholder="Search stocks or ETFs"
                placeholderTextColor={colors.muted}
                value={query}
                onChangeText={setQuery}
                autoCorrect={false}
                style={ui.input}
              />
              <FlatList
                data={results}
                keyExtractor={item => item.mint}
                keyboardShouldPersistTaps="handled"
                style={{ maxHeight: Math.min(360, height * 0.38) }}
                ListEmptyComponent={<Message>No matching instruments.</Message>}
                renderItem={({ item }) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={'Select ' + item.ticker + (item.issuer ? ', ' + item.issuer : '')}
                    onPress={() => setPickedStock(item)}
                    style={styles.marketRow}
                  >
                    <Text style={ui.label}>{item.ticker}</Text>
                    <Text style={ui.detail}>{displayStockName(item)}{item.issuer ? ' · ' + item.issuer : ''}</Text>
                  </Pressable>
                )}
              />
            </>
          )}
        </>
      )}
    </Popup>
  );
}

const styles = StyleSheet.create({
  addBell: { width: 26, height: 26, justifyContent: 'center' },
  addBellImage: { width: 23, height: 23 },
  addBadge: { position: 'absolute', top: 0, right: 0, width: 12, height: 12, borderRadius: 6,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panel },
  addStroke: { width: 9, height: 1.5, borderRadius: 1 },
  addVertical: { position: 'absolute', transform: [{ rotate: '90deg' }] },
  create: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.green },
  createPressed: { backgroundColor: '#a3efd0' },
  disabled: { opacity: 0.48 },
  plus: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  plusHorizontal: { position: 'absolute', width: 18, height: 2, borderRadius: 1, backgroundColor: colors.screen },
  plusVertical: { position: 'absolute', width: 2, height: 18, borderRadius: 1, backgroundColor: colors.screen },
  segments: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 16, backgroundColor: '#121a20', borderWidth: 1, borderColor: colors.border },
  segment: { flex: 1, minHeight: 44, padding: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: 'transparent' },
  selectedSegment: { backgroundColor: '#203730', borderColor: '#324b42' },
  segmentPressed: { opacity: 0.72 },
  segmentLabel: { color: colors.muted, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  selectedLabel: { color: colors.green },
  surface: { backgroundColor: colors.panel, borderRadius: 18, borderWidth: 1, borderColor: colors.border },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 24, paddingHorizontal: 16 },
  emptyIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#21352f', alignItems: 'center', justifyContent: 'center' },
  bell: { width: 24, height: 24, tintColor: colors.green },
  emptyBody: { ...ui.detail, textAlign: 'center' },
  alert: { ...ui.between, padding: 12, minHeight: 72, gap: 8 },
  rule: { ...ui.row, ...ui.fill, minHeight: 44, gap: 12 },
  rulePressed: { opacity: 0.7 },
  ruleText: { ...ui.fill, gap: 2 },
  target: { color: colors.text, fontWeight: '600', fontVariant: ['tabular-nums'] },
  fallbackLogo: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#253944', alignItems: 'center', justifyContent: 'center' },
  fallbackLabel: { color: colors.green, fontWeight: '600', fontSize: 14 },
  remove: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#1d2831', alignItems: 'center', justifyContent: 'center' },
  removePressed: { backgroundColor: '#412b35' },
  trash: { width: 20, height: 20, alignItems: 'center' },
  trashHandle: { position: 'absolute', top: 1, width: 8, height: 5, borderWidth: 1.5, borderBottomWidth: 0, borderColor: colors.muted, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  trashLid: { position: 'absolute', top: 5, width: 17, height: 1.5, backgroundColor: colors.muted, borderRadius: 1 },
  trashBin: { position: 'absolute', top: 6, width: 12, height: 13, borderWidth: 1.5, borderTopWidth: 0, borderColor: colors.muted, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  popup: {
    ...ui.section, width: '92%', maxWidth: 420, maxHeight: '90%', alignSelf: 'center', borderRadius: 22,
    borderWidth: 1, borderColor: colors.border,
  },
  stockPopup: { maxWidth: 344 },
  form: { gap: 12 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.screen },
  closeText: { color: colors.text, fontSize: 24, lineHeight: 28 },
  marketRow: { minHeight: 52, justifyContent: 'center', paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
});
