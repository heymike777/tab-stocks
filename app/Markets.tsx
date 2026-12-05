import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, intervals, type Candle, type Chart, type Interval, type MarketSnapshot, type Stock } from './api';
import { Action, Attribution, colors, errorMessage, Message, ui, usd } from './interface';

export function StockList({ snapshot, saved, onOpen, searchEnabled }: {
  snapshot: MarketSnapshot;
  saved?: string[];
  onOpen: (mint: string) => void;
  searchEnabled?: boolean;
}) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const stocks = snapshot.stocks.filter(stock =>
    (!saved || saved.includes(stock.mint)) &&
    (!term || [stock.ticker, stock.name, stock.issuer].some(text => text?.toLowerCase().includes(term))),
  );
  return (
    <View style={ui.section}>
      {searchEnabled && (
        <TextInput
          accessibilityLabel="Search stocks"
          placeholder="Search stocks"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          style={ui.input}
        />
      )}
      {!stocks.length && <Message>{term ? 'No matching stocks.' : 'No stocks in your watchlist.'}</Message>}
      {stocks.map(stock => (
        <Pressable
          key={stock.mint}
          accessibilityRole="button"
          accessibilityLabel={stock.ticker + ', ' + stock.name}
          style={[ui.between, styles.stock]}
          onPress={() => onOpen(stock.mint)}
        >
          <View style={ui.fill}>
            <Text style={ui.label}>{stock.ticker}</Text>
            <Text numberOfLines={1} style={ui.detail}>{stock.name}</Text>
          </View>
          <View style={styles.right}>
            <Text style={ui.label}>{stock.priceUsd === null ? '—' : usd.format(stock.priceUsd)}</Text>
            <Change value={stock.change24h} />
          </View>
        </Pressable>
      ))}
      <Attribution source={snapshot.source} />
    </View>
  );
}

function Change({ value }: { value: number | null }) {
  if (value === null) return <Text style={ui.detail}>—</Text>;
  return <Text style={[ui.detail, { color: value < 0 ? colors.red : colors.green }]}>
    {value > 0 ? '+' : ''}{value.toFixed(2)}%
  </Text>;
}

export function MarketChart({ stock, snapshot, version }: { stock: Stock; snapshot: MarketSnapshot; version: number }) {
  const [interval, setInterval] = useState<Interval>('1h');
  const [reading, setReading] = useState<{ interval: Interval; chart: Chart }>();
  const [failure, setFailure] = useState('');
  const [refresh, setRefresh] = useState(0);
  const chart = reading?.interval === interval ? reading.chart : undefined;
  const mint = stock.mint;

  useEffect(() => {
    let active = true;
    api.chart(mint, interval).then(result => {
      if (active) {
        setReading({ interval, chart: result });
        setFailure('');
      }
    }).catch(error => {
      if (active) setFailure(errorMessage(error));
    });
    return () => { active = false; };
  }, [mint, interval, refresh, version]);

  return (
    <View style={ui.section}>
      <View style={ui.between}>
        <Text style={ui.price}>{stock.priceUsd === null ? '—' : usd.format(stock.priceUsd)}</Text>
        <Change value={stock.change24h} />
      </View>
      <Attribution source={snapshot.source} />
      {stock.issuer && <Text style={ui.detail}>{stock.issuer} · {stock.assetType}</Text>}
      {stock.volume24hUsd !== null && <Text style={ui.detail}>24h volume {usd.format(stock.volume24hUsd)}</Text>}
      <View style={ui.wrap}>
        {intervals.map(value => (
          <Action
            key={value}
            label={value}
            selected={value === interval}
            onPress={() => {
              if (value === interval) return;
              setFailure('');
              setInterval(value);
            }}
          />
        ))}
      </View>
      {chart?.candles.length ? <Candlesticks candles={chart.candles} /> : !failure && (
        <Message>{chart ? 'No candles for this interval.' : 'Loading chart…'}</Message>
      )}
      {chart && <Attribution source={chart.source} />}
      {chart?.stale && <Message>Showing the last available chart.</Message>}
      {failure ? (
        <>
          <Message error>{failure}</Message>
          <Action label="Retry chart" onPress={() => { setFailure(''); setRefresh(value => value + 1); }} />
        </>
      ) : null}
    </View>
  );
}

const chartHeight = 140;
function Candlesticks({ candles }: { candles: Candle[] }) {
  const [width, setWidth] = useState(0);
  const [selection, setSelection] = useState<number>();
  const windowSize = Math.max(12, Math.floor(width / 7));
  const visible = candles.slice(-windowSize);
  const max = Math.max(...visible.map(item => item[2]));
  const min = Math.min(...visible.map(item => item[3]));
  const unit = width / visible.length;
  const scale = (price: number) => 4 + (max - price) / (max - min || 1) * (chartHeight - 8);
  const selected = visible.find(item => item[0] === selection) ?? visible[visible.length - 1];
  return (
    <View>
      <Text style={ui.detail}>{usd.format(max)}</Text>
      <View
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        style={styles.chart}
        accessibilityLabel="Price candlestick chart"
        onStartShouldSetResponder={() => true}
        onResponderRelease={({ nativeEvent }) => {
          const index = Math.floor(nativeEvent.locationX / unit);
          setSelection(visible[index]?.[0]);
        }}
      >
        {width > 0 && visible.map(([time, open, high, low, close], index) => {
          const color = close >= open ? colors.green : colors.red;
          const left = index * unit + unit / 2;
          const wick = scale(high);
          const body = scale(Math.max(open, close));
          return (
            <View key={time} style={StyleSheet.absoluteFill} pointerEvents="none">
              <View style={[styles.candle, styles.wick, { left, top: wick, height: Math.max(1, scale(low) - wick), backgroundColor: color }]} />
              <View style={[styles.candle, { left: left - unit * 0.3, top: body,
                width: unit * 0.6, height: Math.max(2, scale(Math.min(open, close)) - body),
                backgroundColor: color }, selected[0] !== time && styles.unselected]} />
            </View>
          );
        })}
      </View>
      <Text style={ui.detail}>{usd.format(min)}</Text>
      <Text style={ui.detail}>
        {new Date(selected[0] * 1000).toLocaleString()} · Close {usd.format(selected[4])}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stock: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 11 },
  right: { alignItems: 'flex-end' },
  chart: { height: chartHeight, borderBottomWidth: 1, borderBottomColor: colors.border },
  candle: { position: 'absolute' },
  wick: { width: 1 },
  unselected: { opacity: 0.76 },
});
