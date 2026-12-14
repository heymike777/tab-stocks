import { memo, useMemo, useState } from 'react';
import { Image, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Stock } from './api';
import { Action, Attribution, colors, ui, usd } from './interface';
import { Popup } from './Popup';
import { StockLogo } from './StockLogo';

const categories = ['All', 'Stocks', 'ETFs'] as const;
const providers = ['xStocks', 'Ondo Finance', 'Securitize', 'Backpack Securities'] as const;
const allProviders = 'All providers';
export type MarketFilters = {
  category: typeof categories[number];
  provider?: typeof providers[number];
};
export const defaultMarketFilters: MarketFilters = { category: 'All' };

const assetNames = new Map([
  ['nvidia', 'NVIDIA'],
  ['alphabet-class-a', 'Alphabet Class A'],
  ['invesco-qqq-etf', 'Invesco QQQ Trust'],
  ['spdr-s-p-500-etf-trust', 'SPDR S&P 500'],
]);
const tokenNameSuffix = /\s+(?:xStock|\((?:Ondo Tokenized(?: Stock| ETF)?|Backpack Securities|Securitize Tokenized Stock)\))$/i;

export function displayStockName(stock: Stock) {
  const assetName = stock.assetId ? assetNames.get(stock.assetId) : undefined;
  return assetName ?? (stock.name.trim().replace(tokenNameSuffix, '') || stock.ticker);
}

export function filterStocks(stocks: Stock[], query: string, filters: MarketFilters) {
  const term = query.trim().toLowerCase();
  return stocks.filter(stock => matchesFilters(stock, filters) && matchesQuery(stock, term));
}

function matchesFilters(stock: Stock, { category, provider }: MarketFilters) {
  if (provider && stock.issuer?.trim().toLowerCase() !== provider.toLowerCase()) return false;
  const type = stock.assetType?.toLowerCase();
  return category === 'All' || type === (category === 'Stocks' ? 'stock' : 'etf');
}

function matchesQuery(stock: Stock, term: string) {
  return !term || [stock.ticker, stock.name, stock.issuer, displayStockName(stock)]
    .some(text => text?.toLowerCase().includes(term));
}

function underlyingTicker(stock: Stock) {
  const ticker = stock.ticker.trim().toUpperCase();
  switch (stock.issuer?.trim().toLowerCase()) {
    case 'xstocks': return ticker.replace(/(.)X$/, '$1');
    case 'ondo finance': return ticker.replace(/(.)ON$/, '$1');
    case 'backpack securities':
    case 'securitize': return ticker;
    default: return undefined;
  }
}

export type MarketCard = { key: string; ticker: string; name: string; quote: Stock; listings: Stock[] };

export function marketCards(stocks: Stock[], query: string, filters: MarketFilters): MarketCard[] {
  const entries = stocks.map(stock => {
    const type = stock.assetType?.toLowerCase();
    const ticker = underlyingTicker(stock);
    const symbol = (type === 'stock' || type === 'etf') && ticker ? `${type}:${ticker}` : undefined;
    const asset = stock.assetId && type ? `${type}:asset:${stock.assetId}` : undefined;
    return { stock, ticker, symbol, asset };
  });
  const idsBySymbol = new Map<string, Set<string>>();
  for (const { symbol, asset } of entries) {
    if (!symbol || !asset) continue;
    const ids = idsBySymbol.get(symbol) ?? new Set<string>();
    ids.add(asset);
    idsBySymbol.set(symbol, ids);
  }

  const groups = new Map<string, { ticker: string; stocks: Stock[] }>();
  for (const { stock, ticker, symbol, asset } of entries) {
    const linkedIds = symbol ? idsBySymbol.get(symbol) : undefined;
    // Keep an unverified listing separate when its symbol maps to conflicting asset IDs.
    const matchingAsset = linkedIds?.size === 1 ? linkedIds.values().next().value : undefined;
    const key = asset ?? matchingAsset ?? (linkedIds ? undefined : symbol) ?? `mint:${stock.mint}`;
    const group = groups.get(key);
    if (group) group.stocks.push(stock);
    else groups.set(key, { ticker: ticker ?? stock.ticker, stocks: [stock] });
  }

  const term = query.trim().toLowerCase();
  return [...groups].flatMap(([key, group]) => {
    const listings = group.stocks.filter(stock => matchesFilters(stock, filters));
    if (!listings.length || (term && !group.ticker.toLowerCase().includes(term) && !listings.some(stock => matchesQuery(stock, term)))) return [];

    const knownName = group.stocks.map(stock => assetNames.get(stock.assetId ?? '')).find(Boolean);
    const names = group.stocks.map(displayStockName);
    const name = knownName ?? names.find(value => value.toUpperCase() !== group.ticker) ?? names[0];
    // Keep the price and sparkline from the same listing. Use reported volume to choose among priced listings.
    const quote = listings.reduce((best, stock) => stock.priceUsd != null &&
      (best.priceUsd == null || (stock.volume24hUsd ?? -1) > (best.volume24hUsd ?? -1)) ? stock : best);
    return [{ key, ticker: group.ticker, name, quote, listings }];
  });
}

const shortUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const stockPrice = (price: number | null) => price == null ? '—' : (price >= 1 ? shortUsd : usd).format(price);
export const stockChange = (change: number | null) => change == null ? '—' : `${change > 0 ? '+' : ''}${change.toFixed(2)}%`;

export function BoardHeader({ query, filters, source, onSearch, onFilters }: {
  query: string;
  filters: MarketFilters;
  source?: string;
  onSearch: (text: string) => void;
  onFilters: (filters: MarketFilters) => void;
}) {
  return (
    <View style={styles.header}>
      <Image
        source={require('./assets/tabstocks-logo.png')}
        style={styles.brand}
        resizeMode="contain"
        accessible
        accessibilityRole="header"
        accessibilityLabel="TabStocks"
      />
      <View style={styles.controls}>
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
        <StockFilter filters={filters} onApply={onFilters} />
      </View>
      {source && <Attribution source={source} />}
    </View>
  );
}

function StockFilter({ filters, onApply }: { filters: MarketFilters; onApply: (filters: MarketFilters) => void }) {
  const [draft, setDraft] = useState<MarketFilters>();
  const active = filters.category !== 'All' || filters.provider !== undefined;
  const summary = active ? [filters.category === 'All' ? 'All asset types' : filters.category, filters.provider ?? allProviders].join(', ') : 'No active filters';

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Filter stocks"
        accessibilityValue={{ text: summary }}
        accessibilityState={{ expanded: draft !== undefined }}
        onPress={() => {
          Keyboard.dismiss();
          setDraft(filters);
        }}
        style={({ pressed }) => [styles.filterButton, active && styles.categorySelected, pressed && styles.filterPressed]}
      >
        <View style={styles.filterIcon} accessible={false} importantForAccessibility="no-hide-descendants">
          {[18, 12, 6].map(width => (
            <View key={width} style={[styles.filterLine, { width }, active && styles.filterLineActive]} />
          ))}
        </View>
        {active && <View style={styles.filterDot} />}
      </Pressable>
      {draft && (
        <Popup onClose={() => setDraft(undefined)} panelStyle={styles.filterPopup}>
          {dismiss => (
            <ScrollView bounces={false} contentContainerStyle={styles.filterContent}>
              <View style={ui.between}>
                <Text accessibilityRole="header" style={ui.heading}>Filters</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Close filters" onPress={dismiss} style={styles.clear}>
                  <Text style={styles.clearGlyph}>×</Text>
                </Pressable>
              </View>
              <View style={styles.filterGroup}>
                <Text accessibilityRole="header" style={ui.label}>Asset type</Text>
                <View accessibilityRole="radiogroup" style={styles.categories}>
                  {categories.map(item => {
                    const checked = item === draft.category;
                    return (
                      <Pressable
                        key={item}
                        accessibilityRole="radio"
                        accessibilityLabel={item === 'All' ? 'All asset types' : item + ' only'}
                        accessibilityState={{ checked }}
                        onPress={() => setDraft({ ...draft, category: item })}
                        style={[styles.category, checked && styles.categorySelected]}
                      >
                        <Text style={[styles.categoryLabel, checked && styles.categoryLabelSelected]}>{item}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
              <View style={styles.filterGroup}>
                <Text accessibilityRole="header" style={ui.label}>Stock provider</Text>
                <View accessibilityRole="radiogroup" style={styles.providerOptions}>
                  {[undefined, ...providers].map(item => {
                    const label = item ?? allProviders;
                    const checked = item === draft.provider;
                    return (
                      <Pressable
                        key={label}
                        accessibilityRole="radio"
                        accessibilityLabel={label}
                        accessibilityState={{ checked }}
                        onPress={() => setDraft({ ...draft, provider: item })}
                        style={({ pressed }) => [styles.providerOption, (pressed || checked) && styles.providerOptionSelected]}
                      >
                        <Text style={[styles.providerLabel, checked && styles.categoryLabelSelected]}>{label}</Text>
                        <View style={[styles.providerRadio, checked && styles.providerRadioSelected]}>
                          {checked && <View style={styles.providerDot} />}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
              <View style={ui.row}>
                <Action label="Reset" onPress={() => setDraft(defaultMarketFilters)} />
                <View style={ui.fill}>
                  <Action primary label="Apply filters" onPress={() => { onApply(draft); dismiss(); }} />
                </View>
              </View>
            </ScrollView>
          )}
        </Popup>
      )}
    </>
  );
}

export const StockCard = memo(function Card({ stock, group, onOpen, onQuickActions }: {
  stock: Stock;
  group?: MarketCard;
  onOpen: (stock: Stock, group?: MarketCard) => void;
  onQuickActions?: (stock: Stock, group?: MarketCard) => void;
}) {
  const change = stock.change24h;
  const changeText = stockChange(change);
  const displayPrice = stockPrice(stock.priceUsd);
  const name = displayStockName(stock);
  const quote = displayPrice + ', 24h change ' + changeText;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={group ? `${group.name}, ${group.ticker}, ${group.listings.length} listings` : `${stock.ticker}, ${name}`}
      accessibilityHint={group ? 'Choose a stock provider' : undefined}
      accessibilityValue={{ text: stock.issuer ? quote + ', provider ' + stock.issuer : quote }}
      accessibilityActions={onQuickActions ? [{ name: 'quickActions', label: 'Quick actions' }] : undefined}
      onAccessibilityAction={event => {
        if (event.nativeEvent.actionName === 'quickActions') onQuickActions?.(stock, group);
      }}
      onPress={() => onOpen(stock, group)}
      onLongPress={onQuickActions ? () => onQuickActions(stock, group) : undefined}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.cardHeader}>
        <StockLogo stock={stock} />
        <View style={styles.tokenIdentity}>
          <Text numberOfLines={1} style={styles.ticker}>{group?.name ?? stock.ticker}</Text>
          <View style={styles.instrumentMeta}>
            <Text numberOfLines={1} style={styles.instrumentName}>{group?.ticker ?? name}</Text>
            {group && (
              <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.listingCount}>
                <Text style={styles.listingCountLabel}>{group.listings.length}</Text>
                <View style={styles.listingChevron} />
              </View>
            )}
          </View>
        </View>
      </View>
      {group && stock.issuer && stock.priceUsd != null && (
        <Text numberOfLines={1} style={styles.instrumentName}>Quote · {stock.issuer}</Text>
      )}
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

export function StockCardSkeleton() {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={[styles.skeletonIcon, styles.skeletonFill]} />
        <View style={styles.skeletonIdentity}>
          <View style={[styles.skeletonBar, styles.skeletonTicker]} />
          <View style={[styles.skeletonBar, styles.skeletonName]} />
        </View>
      </View>
      <View style={styles.trend}>
        <View style={[styles.trendGrid, styles.skeletonGrid]} />
      </View>
      <View style={styles.quote}>
        <View style={[styles.skeletonBar, styles.skeletonPrice]} />
        <View style={[styles.skeletonBar, styles.skeletonChange]} />
      </View>
    </View>
  );
}

export function Sparkline({ prices, height = trendHeight }: { prices?: number[] | null; height?: number }) {
  const [width, setWidth] = useState(0);
  const values = useMemo(() => (prices ?? []).filter(Number.isFinite), [prices]);
  const points = useMemo(() => {
    if (values.length < 2 || width < 8) return [];
    const min = Math.min(...values);
    const max = Math.max(...values);
    return values.map((value, index) => ({
      x: 2 + index * (width - 4) / (values.length - 1),
      y: max === min ? height / 2 : 3 + (max - value) * (height - 6) / (max - min),
    }));
  }, [height, values, width]);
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
      style={[styles.trend, { height }]}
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
  brand: { width: 116, height: 23, flexShrink: 0 },
  controls: { flexDirection: 'row', gap: 8 },
  search: {
    flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12,
    backgroundColor: '#141e26', borderWidth: 1, borderColor: '#273741', borderRadius: 14,
  },
  searchIcon: { width: 17, height: 17 },
  searchLens: { width: 12, height: 12, borderWidth: 1.5, borderColor: colors.muted, borderRadius: 6 },
  searchHandle: {
    position: 'absolute', top: 11, left: 10, width: 6, height: 1.5,
    borderRadius: 1, backgroundColor: colors.muted, transform: [{ rotate: '45deg' }],
  },
  searchInput: { flex: 1, minWidth: 0, minHeight: 44, color: colors.text, fontSize: 15, paddingVertical: 0, paddingRight: 8 },
  clear: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  clearGlyph: { color: colors.muted, fontSize: 22 },
  filterButton: {
    minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center',
    borderRadius: 14, borderWidth: 1, borderColor: '#273741', backgroundColor: '#141e26',
  },
  filterPressed: { opacity: 0.75 },
  filterIcon: { alignItems: 'center', gap: 4 },
  filterLine: { height: 2, borderRadius: 1, backgroundColor: colors.muted },
  filterLineActive: { backgroundColor: colors.green },
  filterDot: { position: 'absolute', top: 7, right: 7, width: 5, height: 5, borderRadius: 3, backgroundColor: colors.green },
  filterPopup: {
    width: '92%', maxWidth: 380, maxHeight: '85%', alignSelf: 'center', backgroundColor: colors.panel,
    borderWidth: 1, borderColor: colors.border, borderRadius: 22, overflow: 'hidden',
  },
  filterContent: { gap: 16, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  filterGroup: { gap: 8 },
  categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  category: {
    flexGrow: 1, minHeight: 44, minWidth: 64, justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#141e26',
    borderWidth: 1, borderColor: '#25323d',
  },
  categorySelected: { backgroundColor: '#213b33', borderColor: '#365a4d' },
  categoryLabel: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  categoryLabelSelected: { color: colors.green },
  gridLabel: { color: colors.muted, fontSize: 12 },
  providerLabel: { ...ui.label, flexShrink: 1 },
  providerOptions: { gap: 4 },
  providerOption: { ...ui.between, minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  providerOptionSelected: { backgroundColor: '#213b33' },
  providerRadio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  providerRadioSelected: { borderColor: colors.green },
  providerDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green },
  card: {
    flexGrow: 1, minHeight: 126, backgroundColor: colors.panel, borderRadius: 16,
    borderWidth: 1, borderColor: '#293842', padding: 10, gap: 8,
  },
  cardPressed: { backgroundColor: '#213339', borderColor: '#4b7566' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  skeletonIcon: { width: 31, height: 31, borderRadius: 10 },
  tokenIdentity: { flex: 1, minWidth: 0 },
  ticker: { color: colors.text, fontSize: 15, fontWeight: '700' },
  instrumentMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  listingCount: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 6, borderRadius: 6, backgroundColor: '#253944' },
  listingCountLabel: { color: colors.text, fontSize: 11, fontWeight: '700' },
  listingChevron: { width: 5, height: 5, marginTop: -2, borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.muted, transform: [{ rotate: '45deg' }] },
  instrumentName: { flexShrink: 1, color: colors.muted, fontSize: 12 },
  trend: { height: trendHeight, overflow: 'hidden' },
  trendGrid: {
    position: 'absolute', left: 0, right: 0, top: 8, bottom: 8, borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#2c3b44',
  },
  trendSegment: { position: 'absolute', height: 1.65, borderRadius: 1 },
  trendTip: { position: 'absolute', width: 4, height: 4, borderRadius: 2 },
  skeletonFill: { backgroundColor: '#253139' },
  skeletonIdentity: { flex: 1, gap: 5 },
  skeletonBar: { backgroundColor: '#27343d', borderRadius: 4 },
  skeletonTicker: { width: '48%', height: 10 },
  skeletonName: { width: '70%', height: 7, opacity: 0.65 },
  skeletonGrid: { borderColor: '#25313a' },
  skeletonPrice: { width: '43%', height: 14 },
  skeletonChange: { width: '26%', height: 16, opacity: 0.75 },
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
