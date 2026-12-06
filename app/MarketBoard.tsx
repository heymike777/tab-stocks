import { memo, useMemo, useState } from 'react';
import { Image, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { MarketSnapshot, Stock } from './api';
import { Attribution, colors, ui, usd } from './interface';
import { Popup } from './Popup';

const categories = ['All', 'Stocks', 'ETFs'] as const;
const providers = ['xStocks', 'Ondo Finance', 'Securitize', 'Backpack Securities'] as const;
const allProviders = 'All providers';
export type MarketCategory = typeof categories[number];
export type MarketProvider = typeof providers[number];

export function filterStocks(stocks: Stock[], query: string, category: MarketCategory, provider?: MarketProvider) {
  const term = query.trim().toLowerCase();
  const issuer = provider?.toLowerCase();
  return stocks.filter(stock => {
    if (issuer && stock.issuer?.trim().toLowerCase() !== issuer) return false;
    const type = stock.assetType?.toLowerCase();
    if (category === 'Stocks' && type !== 'stock') return false;
    if (category === 'ETFs' && type !== 'etf') return false;
    return !term || [stock.ticker, stock.name, stock.issuer].some(text => text?.toLowerCase().includes(term));
  });
}

const updatedTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const shortUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function BoardHeader({ snapshot, query, category, provider, count, onSearch, onCategory, onProvider }: {
  snapshot?: MarketSnapshot;
  query: string;
  category: MarketCategory;
  provider?: MarketProvider;
  count: number;
  onSearch: (text: string) => void;
  onCategory: (category: MarketCategory) => void;
  onProvider: (provider?: MarketProvider) => void;
}) {
  const timestamp = snapshot ? new Date(snapshot.fetchedAt) : null;
  const updated = timestamp && Number.isFinite(timestamp.getTime());

  return (
    <View style={styles.header}>
      <View style={ui.between}>
        <View style={styles.brand} accessibilityLabel="TabStocks">
          <View style={styles.brandMark} accessible={false}>
            <View style={[styles.brandBar, styles.markShort]} />
            <View style={[styles.brandBar, styles.markTall]} />
            <View style={styles.brandBar} />
          </View>
          <Text style={styles.brandText}>TabStocks</Text>
        </View>
        {updated && snapshot ? (
          <View style={styles.timestamp}>
            <Attribution source={snapshot.source} compact />
            <View style={[styles.statusDot, snapshot.stale && styles.statusStale]} />
            <Text style={ui.detail}>{snapshot.stale ? 'Cached ' : ''}{updatedTime.format(timestamp)}</Text>
          </View>
        ) : null}
      </View>
      <Text accessibilityRole="header" style={styles.title}>Stocks</Text>
      <View style={styles.search}>
        <View style={styles.searchIcon} accessible={false}>
          <View style={styles.searchLens} />
          <View style={styles.searchHandle} />
        </View>
        <TextInput
          accessibilityLabel="Search stocks"
          placeholder="Search stocks"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={onSearch}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          style={styles.searchInput}
        />
        {query ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear stock search" onPress={() => onSearch('')} style={styles.clear}>
            <Text style={styles.clearGlyph}>×</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.categories} accessibilityRole="tablist">
        {categories.map(item => (
          <Pressable
            key={item}
            accessibilityRole="tab"
            accessibilityLabel={item === 'All' ? 'All asset types' : item + ' only'}
            accessibilityState={{ selected: item === category }}
            onPress={() => onCategory(item)}
            style={[styles.category, item === category && styles.categorySelected]}
          >
            <Text style={[styles.categoryLabel, item === category && styles.categoryLabelSelected]}>{item}</Text>
          </Pressable>
        ))}
      </View>
      <View style={ui.between}>
        <ProviderFilter provider={provider} onChange={onProvider} />
        {snapshot && (
          <View style={styles.gridSummary}>
            <Text style={[styles.gridLabel, styles.instrumentCount]}>{count} {count === 1 ? 'instrument' : 'instruments'}</Text>
            <Text style={styles.gridLabel}>7D chart · 24H change</Text>
          </View>
        )}
      </View>
    </View>
  );
}

function ProviderFilter({ provider, onChange }: { provider?: MarketProvider; onChange: (provider?: MarketProvider) => void }) {
  const [open, setOpen] = useState(false);
  const current = provider ?? allProviders;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Filter by provider"
        accessibilityValue={{ text: current }}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
        style={[styles.category, styles.providerTrigger, provider && styles.categorySelected]}
      >
        <Text style={[styles.categoryLabel, styles.providerLabel, provider && styles.categoryLabelSelected]}>{current}</Text>
        <View style={[styles.providerChevron, provider && styles.selectedChevron]} />
      </Pressable>
      {open && (
        <Popup onClose={() => setOpen(false)} panelStyle={styles.providerPopup}>
          {dismiss => (
            <ScrollView bounces={false} contentContainerStyle={styles.providerContent}>
              <View style={ui.between}>
                <Text accessibilityRole="header" style={ui.heading}>Stock providers</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Close providers" onPress={dismiss} style={styles.clear}>
                  <Text style={styles.clearGlyph}>×</Text>
                </Pressable>
              </View>
              <View accessibilityRole="radiogroup" style={styles.providerOptions}>
                {[undefined, ...providers].map(item => {
                  const label = item ?? allProviders;
                  const checked = item === provider;
                  return (
                    <Pressable
                      key={label}
                      accessibilityRole="radio"
                      accessibilityLabel={label}
                      accessibilityState={{ checked }}
                      onPress={() => {
                        onChange(item);
                        dismiss();
                      }}
                      style={({ pressed }) => [styles.providerOption, (pressed || checked) && styles.providerOptionSelected]}
                    >
                      <Text style={[ui.label, styles.providerLabel, checked && styles.categoryLabelSelected]}>{label}</Text>
                      <View style={[styles.providerRadio, checked && styles.providerRadioSelected]}>
                        {checked && <View style={styles.providerDot} />}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          )}
        </Popup>
      )}
    </>
  );
}

export const StockCard = memo(function Card({ stock, onOpen }: { stock: Stock; onOpen: (mint: string) => void }) {
  const image = stock.image?.startsWith('https://') ? stock.image : undefined;
  const [failedImage, setFailedImage] = useState<string>();
  const change = stock.change24h;
  const changeText = change == null ? '—' : (change > 0 ? '+' : '') + change.toFixed(2) + '%';
  const displayPrice = stock.priceUsd == null ? '—' : (stock.priceUsd >= 1 ? shortUsd : usd).format(stock.priceUsd);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={stock.ticker + ', ' + stock.name}
      accessibilityValue={{ text: displayPrice + ', 24h change ' + changeText }}
      onPress={() => onOpen(stock.mint)}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.cardHeader}>
        <View style={styles.tokenIcon} accessible={false}>
          <Text style={styles.tokenInitials}>{stock.ticker.slice(0, 2).toUpperCase()}</Text>
          {image && image !== failedImage ? (
            <Image source={{ uri: image }} onError={() => setFailedImage(image)} style={styles.logo} resizeMode="cover" />
          ) : null}
        </View>
        <View style={styles.tokenIdentity}>
          <Text numberOfLines={1} style={styles.ticker}>{stock.ticker}</Text>
          <Text numberOfLines={1} style={styles.issuer}>{stock.issuer ?? stock.name}</Text>
        </View>
      </View>
      <Sparkline prices={stock.trend7d} />
      <View style={styles.quote}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.cardPrice}>{displayPrice}</Text>
        <View style={[styles.change, change != null && (change < 0 ? styles.changeDown : styles.changeUp)]}>
          <Text numberOfLines={1} style={[styles.changeText, change != null && (change < 0 ? styles.downText : styles.upText)]}>
            {changeText}
          </Text>
        </View>
      </View>
    </Pressable>
  );
});

const trendHeight = 34;
function Sparkline({ prices }: { prices?: number[] | null }) {
  const [width, setWidth] = useState(0);
  const values = useMemo(() => (prices ?? []).filter(Number.isFinite), [prices]);
  const points = useMemo(() => {
    if (values.length < 2 || width < 8) return [];
    const min = Math.min(...values);
    const max = Math.max(...values);
    return values.map((value, index) => ({
      x: 2 + index * (width - 4) / (values.length - 1),
      y: max === min ? trendHeight / 2 : 3 + (max - value) * (trendHeight - 6) / (max - min),
    }));
  }, [values, width]);
  if (values.length < 2) {
    return <View style={styles.emptyTrend}><Text style={styles.gridLabel}>History unavailable</Text></View>;
  }
  const trendColor = values[values.length - 1] < values[0] ? colors.red : colors.green;
  return (
    <View
      testID="stock-sparkline"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      style={styles.trend}
    >
      <View style={styles.trendGrid} />
      {points.slice(1).map((next, index) => {
        const previous = points[index];
        const dx = next.x - previous.x;
        const dy = next.y - previous.y;
        const length = Math.hypot(dx, dy) + 1;
        return (
          <View
            key={index}
            style={[styles.trendSegment, {
              top: (previous.y + next.y) / 2,
              left: (previous.x + next.x - length) / 2,
              width: length,
              backgroundColor: trendColor,
              transform: [{ rotate: Math.atan2(dy, dx) + 'rad' }],
            }]}
          />
        );
      })}
      {points.length > 0 && (
        <View style={[styles.trendTip, {
          left: points[points.length - 1].x - 2,
          top: points[points.length - 1].y - 1,
          backgroundColor: trendColor,
        }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: 12, marginBottom: 12 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  brandMark: {
    width: 23, height: 23, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 2, borderRadius: 7, backgroundColor: '#203b34',
  },
  brandBar: { width: 2, height: 9, backgroundColor: colors.green, borderRadius: 1 },
  markShort: { height: 6, marginTop: 3 },
  markTall: { height: 13, marginBottom: 2 },
  brandText: { color: colors.text, fontSize: 14, fontWeight: '700' },
  timestamp: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', flexShrink: 1, gap: 6 },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.green },
  statusStale: { backgroundColor: '#dfa96a' },
  title: { color: colors.text, fontSize: 38, fontWeight: '700', letterSpacing: -1.5 },
  search: {
    minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 12,
    backgroundColor: '#141e26', borderWidth: 1, borderColor: '#273741', borderRadius: 14,
  },
  searchIcon: { width: 17, height: 17 },
  searchLens: { width: 12, height: 12, borderWidth: 1.5, borderColor: colors.muted, borderRadius: 6 },
  searchHandle: {
    position: 'absolute', top: 11, left: 10, width: 6, height: 1.5,
    borderRadius: 1, backgroundColor: colors.muted, transform: [{ rotate: '45deg' }],
  },
  searchInput: { flex: 1, minWidth: 0, minHeight: 44, color: colors.text, fontSize: 15, paddingVertical: 0 },
  clear: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  clearGlyph: { color: colors.muted, fontSize: 22 },
  categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  category: {
    minHeight: 44, minWidth: 58, justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 14, borderRadius: 13, backgroundColor: '#141e26',
    borderWidth: 1, borderColor: '#25323d',
  },
  categorySelected: { backgroundColor: '#213b33', borderColor: '#365a4d' },
  categoryLabel: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  categoryLabelSelected: { color: colors.green },
  providerTrigger: { flexDirection: 'row', flexShrink: 1, gap: 9, paddingHorizontal: 12, paddingVertical: 6 },
  providerLabel: { flexShrink: 1 },
  providerChevron: { width: 7, height: 7, marginBottom: 3, borderBottomWidth: 1.5, borderRightWidth: 1.5, borderColor: colors.muted, transform: [{ rotate: '45deg' }] },
  selectedChevron: { borderColor: colors.green },
  gridSummary: { flexShrink: 1, alignItems: 'flex-end', gap: 2 },
  gridLabel: { color: colors.muted, fontSize: 12 },
  instrumentCount: { color: colors.text, fontWeight: '700' },
  providerPopup: { width: '92%', maxWidth: 380, maxHeight: '85%', alignSelf: 'center', backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.border, borderRadius: 22 },
  providerContent: { gap: 10, padding: 14 },
  providerOptions: { gap: 4 },
  providerOption: { ...ui.between, minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 11 },
  providerOptionSelected: { backgroundColor: '#213b33' },
  providerRadio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  providerRadioSelected: { borderColor: colors.green },
  providerDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green },
  card: {
    minHeight: 126, backgroundColor: colors.panel, borderRadius: 16,
    borderWidth: 1, borderColor: '#293842', padding: 10, gap: 8,
  },
  cardPressed: { backgroundColor: '#213339', borderColor: '#4b7566' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tokenIcon: {
    width: 31, height: 31, borderRadius: 10, backgroundColor: '#253944',
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  tokenInitials: { color: colors.green, fontWeight: '700', fontSize: 12 },
  logo: { position: 'absolute', top: 0, left: 0, width: 31, height: 31 },
  tokenIdentity: { flex: 1, minWidth: 0 },
  ticker: { color: colors.text, fontSize: 15, fontWeight: '700' },
  issuer: { color: colors.muted, fontSize: 12 },
  trend: { height: trendHeight, overflow: 'hidden' },
  trendGrid: {
    position: 'absolute', left: 0, right: 0, top: 8, bottom: 8, borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#2c3b44',
  },
  trendSegment: { position: 'absolute', height: 1.65, borderRadius: 1 },
  trendTip: { position: 'absolute', width: 4, height: 4, borderRadius: 2 },
  emptyTrend: { height: trendHeight, justifyContent: 'center' },
  quote: { flexDirection: 'row', alignItems: 'center', gap: 4, justifyContent: 'space-between' },
  cardPrice: { flexShrink: 1, color: colors.text, fontSize: 19, fontWeight: '700', fontVariant: ['tabular-nums'] },
  change: { paddingHorizontal: 5, paddingVertical: 3, borderRadius: 7, backgroundColor: '#232d36' },
  changeUp: { backgroundColor: '#203a34' },
  changeDown: { backgroundColor: '#3a2932' },
  changeText: { color: colors.muted, fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  upText: { color: colors.green },
  downText: { color: colors.red },
});
