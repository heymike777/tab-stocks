import { useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Stock } from './api';
import { Attribution, colors, ui } from './interface';
import { type MarketCard, stockChange, stockPrice } from './MarketBoard';
import { StockSheet } from './StockTrade';

// Product descriptions from xstocks.com/partner, ondo.finance/blog/global-markets-live-on-solana,
// wallet.backpack.exchange/tokenized-stocks/assets and stocks.securitize.io.
const providerDescriptions = new Map([
  ['xstocks', 'Backed’s tokens track the performance of stocks and ETFs.'],
  ['ondo finance', 'Ondo Stocks offers direct minting and redemption to eligible users.'],
  ['backpack securities', 'Eligible customers can convert tokens to underlying shares on Backpack Exchange.'],
  ['securitize', 'Securitize Stocks offers security entitlements to eligible investors.'],
]);

const volume = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 1 });
const volumeUnits = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']] as const;

function formatVolume(value: number | null) {
  if (value == null) return '—';
  const [scale, suffix] = volumeUnits.find(([size]) => value >= size) ?? [1, ''];
  return `$${volume.format(value / scale)}${suffix}`;
}

export function ProviderPicker({ card, source, quickActions, onClose, onSelect }: {
  card: MarketCard;
  source?: string;
  quickActions: boolean;
  onClose: () => void;
  onSelect: (stock: Stock) => void;
}) {
  const choice = useRef<string>(undefined);
  return (
    <StockSheet
      title={card.name}
      subtitle={`${card.ticker} · ${quickActions ? 'Choose a provider for quick actions' : 'Choose a provider'}`}
      closeLabel="Close provider picker"
      quickStock={card.quote}
      onClose={() => {
        const selected = card.listings.find(stock => stock.mint === choice.current);
        onClose();
        if (selected) onSelect(selected);
      }}
    >
      {dismiss => (
        <View style={styles.options}>
          {card.listings.map(stock => {
            const issuer = stock.issuer?.trim() || 'Provider unavailable';
            const description = providerDescriptions.get(issuer.toLowerCase());
            const price = stockPrice(stock.priceUsd);
            const change = stockChange(stock.change24h);
            const traded = formatVolume(stock.volume24hUsd);
            return (
              <Pressable
                key={stock.mint}
                accessibilityRole="button"
                accessibilityLabel={`${issuer}, ${stock.ticker}`}
                accessibilityValue={{ text: `Price ${price}, 24-hour change ${change}, 24-hour volume ${traded}` }}
                accessibilityHint={description}
                onPress={() => {
                  if (choice.current) return;
                  choice.current = stock.mint;
                  dismiss();
                }}
                style={({ pressed }) => [styles.option, pressed && styles.pressed]}
              >
                <View style={styles.header}>
                  <Text style={[ui.label, styles.issuer]}>{issuer}</Text>
                  <Text style={styles.symbol}>{stock.ticker}</Text>
                  <View accessible={false} importantForAccessibility="no" style={styles.chevron} />
                </View>
                {description && <Text style={ui.detail}>{description}</Text>}
                <View style={styles.metrics}>
                  <Text style={styles.price}>{price}</Text>
                  <Text style={[ui.detail, stock.change24h != null && { color: stock.change24h < 0 ? colors.red : colors.green }]}>
                    {`${change} · 24h`}
                  </Text>
                  <Text style={ui.detail}>{`24h vol ${traded}`}</Text>
                </View>
              </Pressable>
            );
          })}
          <Text style={ui.detail}>Each listing is a separate Solana token. Issuer terms and trading availability can vary.</Text>
          {source && <Attribution source={source} />}
        </View>
      )}
    </StockSheet>
  );
}

const styles = StyleSheet.create({
  options: { paddingHorizontal: 8, paddingVertical: 8, gap: 8 },
  option: { gap: 4, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 14, backgroundColor: colors.screen },
  pressed: { borderColor: '#4b7566', backgroundColor: '#213339' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  issuer: { flex: 1 },
  symbol: { color: colors.text, backgroundColor: '#253944', borderRadius: 6, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 3, fontSize: 12, fontWeight: '600' },
  chevron: { width: 7, height: 7, marginRight: 4, borderTopWidth: 1.5, borderRightWidth: 1.5, borderColor: colors.muted, transform: [{ rotate: '45deg' }] },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4 },
  price: { ...ui.label, fontVariant: ['tabular-nums'] },
});
