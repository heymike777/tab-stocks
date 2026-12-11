import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { api, ApiError, intervals, type Candle, type Chart, type Interval, type MarketSnapshot, type Stock } from './api';
import { Action, Attribution, colors, errorMessage, Message, ui, usd } from './interface';
import { Sparkline } from './MarketBoard';
import { track } from './analytics';

const axisWidth = 68;
const volumeHeight = 48;
const dateOnly = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const clockOnly = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const timestamp = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const volumeLabel = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export function MarketChart({ stock, snapshot, version }: { stock: Stock; snapshot: MarketSnapshot; version: number }) {
  const [interval, setInterval] = useState<Interval>('1h');
  const [charts, setCharts] = useState<Partial<Record<Interval, Chart>>>({});
  const [failure, setFailure] = useState('');
  const [unavailableMint, setUnavailableMint] = useState<string>();
  const [retry, setRetry] = useState(0);
  const { height } = useWindowDimensions();
  const plotHeight = Math.round(Math.max(250, Math.min(height * 0.41, 435)));
  const chart = charts[interval];
  const mint = stock.mint;
  const poolUnavailable = unavailableMint === mint;

  useEffect(() => {
    if (poolUnavailable) return;
    let active = true;
    api.chart(mint, interval).then(result => {
      if (active) {
        setCharts(current => ({ ...current, [interval]: result }));
        setFailure('');
      }
    }).catch(error => {
      if (!active) return;
      if (error instanceof ApiError && error.status === 404 && error.message === 'No Solana trading pool for this stock') {
        setUnavailableMint(mint);
      } else {
        setFailure(errorMessage(error));
      }
    });
    return () => { active = false; };
  }, [mint, interval, poolUnavailable, retry, version]);

  const change = stock.change24h;
  return (
    <View style={styles.section}>
      <View style={styles.quote}>
        <View style={ui.row}>
          <Text style={styles.price}>{stock.priceUsd === null ? '—' : usd.format(stock.priceUsd)}</Text>
          {change !== null && (
            <Text style={[styles.change, change < 0 && styles.changeDown]}>
              {change > 0 ? '+' : ''}{change.toFixed(2)}%  24h
            </Text>
          )}
        </View>
        {stock.volume24hUsd !== null && <Text style={ui.detail}>24h volume {usd.format(stock.volume24hUsd)}</Text>}
      </View>
      {poolUnavailable ? (
        <PriceHistory prices={stock.trend7d} snapshot={snapshot} />
      ) : <View style={styles.chartCard}>
        <View accessibilityRole="tablist" accessibilityLabel="Chart timeframe" style={styles.periods}>
          {intervals.map(value => (
            <Pressable
              key={value}
              accessibilityRole="tab"
              accessibilityLabel={value}
              accessibilityState={{ selected: interval === value }}
              style={[styles.period, interval === value && styles.activePeriod]}
              onPress={() => {
                if (value === interval) return;
                track('chart_timeframe_selected', { timeframe: value });
                setFailure('');
                setInterval(value);
              }}
            >
              <Text style={[styles.periodText, interval === value && styles.activePeriodText]}>{value}</Text>
            </Pressable>
          ))}
        </View>
        {chart?.candles.length ? (
          <Candlesticks key={interval} candles={chart.candles} interval={interval} plotHeight={plotHeight} />
        ) : (
          <View style={[styles.placeholder, { minHeight: plotHeight + volumeHeight }]}>
            {!chart && !failure && <ActivityIndicator color={colors.green} />}
            <Message>{chart ? 'No candles for this timeframe.' : failure ? 'Chart unavailable.' : 'Loading chart…'}</Message>
          </View>
        )}
        <View style={styles.attribution}>
          <Attribution source={chart?.source ?? snapshot.source} />
          {chart && chart.source !== snapshot.source && <Attribution source={snapshot.source} />}
          {chart?.stale && <Message>Showing the last available chart.</Message>}
          {failure ? (
            <>
              <Message error>{failure}</Message>
              <Action label="Retry chart" onPress={() => { setFailure(''); setRetry(value => value + 1); }} />
            </>
          ) : null}
        </View>
      </View>}
    </View>
  );
}

function PriceHistory({ prices, snapshot }: { prices: Stock['trend7d']; snapshot: MarketSnapshot }) {
  const values = (prices ?? []).filter(Number.isFinite);
  const hasHistory = values.length >= 2;
  const min = hasHistory ? Math.min(...values) : 0;
  const max = hasHistory ? Math.max(...values) : 0;
  return (
    <View style={styles.chartCard}>
      <View style={styles.history}>
        <Text accessibilityRole="header" style={ui.heading}>{hasHistory ? '7-day price history' : 'Price history unavailable'}</Text>
        <Text style={ui.detail}>Solana candles are unavailable for this token.</Text>
        {hasHistory && (
          <View
            accessible
            accessibilityLabel={min === max ? 'Price history at ' + usd.format(min) :
              'Price history from ' + usd.format(min) + ' to ' + usd.format(max)}
            style={styles.historyPlot}
          >
            <View style={ui.fill}><Sparkline prices={values} height={188} /></View>
            <View style={[styles.historyAxis, min === max && styles.flatHistoryAxis]}>
              <Text style={ui.detail}>{usd.format(max)}</Text>
              {min < max && <Text style={ui.detail}>{usd.format(min)}</Text>}
            </View>
          </View>
        )}
        {hasHistory && snapshot.stale && <Message>Showing the last available prices.</Message>}
      </View>
      <View style={styles.attribution}><Attribution source={snapshot.source} /></View>
    </View>
  );
}

function Candlesticks({ candles, interval, plotHeight }: { candles: Candle[]; interval: Interval; plotHeight: number }) {
  const [width, setWidth] = useState(0);
  const [selection, setSelection] = useState<number>();
  const visible = candles.slice(-Math.max(20, Math.floor(width / 6)));
  const selectedIndex = visible.findIndex(item => item[0] === selection);
  const latest = visible[visible.length - 1];
  const candle = visible[selectedIndex] ?? latest;
  const [time, open, high, low, close, volume] = candle;
  const min = Math.min(...visible.map(item => item[3]));
  const max = Math.max(...visible.map(item => item[2]));
  const padding = (max - min || Math.abs(max) * 0.02 || 0.01) * 0.09;
  const bottom = Math.max(0, min - padding);
  const top = max + padding;
  const fractionDigits = Math.max(2, Math.min(12, 1 - Math.floor(Math.log10(top - bottom))));
  const prices = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: fractionDigits });
  const scale = (value: number) => (top - value) / (top - bottom) * plotHeight;
  const unit = width / visible.length;
  const maxVolume = Math.max(1, ...visible.map(item => item[5]));
  const cursorY = scale(close);
  const cursorColor = close >= open ? colors.green : colors.red;
  const tickCount = Math.min(4, visible.length);
  const showTimes = interval !== '4h' && interval !== '1d';
  const spansDays = dateOnly.format(visible[0][0] * 1000) !== dateOnly.format(latest[0] * 1000);
  const timeTicks = Array.from({ length: tickCount }, (_, index) =>
    Math.round(index * (visible.length - 1) / Math.max(1, tickCount - 1)));

  return (
    <>
      <View style={styles.chartInfo}>
        <View style={ui.between}>
          <Text style={styles.chartDate}>{timestamp.format(new Date(time * 1000))}</Text>
          <Text style={styles.metric}>Vol {volumeLabel.format(volume)}</Text>
        </View>
        <View style={styles.metrics}>
          {([['O', open], ['H', high], ['L', low], ['C', close]] as const).map(([label, price]) => (
            <Text key={label} style={styles.metric}>{label} <Text style={styles.metricValue}>{prices.format(price)}</Text></Text>
          ))}
        </View>
      </View>
      <View style={styles.plotRow}>
        <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={[styles.plot, { height: plotHeight + volumeHeight }]}>
          {[0, 1, 2, 3, 4].map(index => <View key={index} style={[styles.horizontal, { top: index * plotHeight / 4 }]} />)}
          {timeTicks.slice(1, -1).map(index => <View key={index} style={[styles.vertical, { left: (index + 0.5) * unit }]} />)}
          {width > 0 && visible.map(([candleTime, first, peak, trough, last, size], index) => {
            const color = last >= first ? colors.green : colors.red;
            const x = (index + 0.5) * unit;
            const bodyWidth = Math.max(1, Math.floor(unit * 0.66));
            const left = x - bodyWidth / 2;
            return (
              <View key={candleTime} pointerEvents="none" style={StyleSheet.absoluteFill}>
                <View style={[styles.mark, styles.wick, { left: x, top: scale(peak), height: Math.max(1, scale(trough) - scale(peak)), backgroundColor: color }]} />
                <View style={[styles.mark, { left, width: bodyWidth, top: scale(Math.max(first, last)), height: Math.max(2, Math.abs(scale(first) - scale(last))), backgroundColor: color }]} />
                <View style={[styles.mark, styles.volume, { left, width: bodyWidth, height: size / maxVolume * (volumeHeight - 8), backgroundColor: color }]} />
              </View>
            );
          })}
          <View style={[styles.horizontal, styles.priceLine, { top: cursorY, borderTopColor: cursorColor }]} />
          {selectedIndex >= 0 && <View style={[styles.vertical, styles.cursor, { left: (selectedIndex + 0.5) * unit }]} />}
          <Pressable
            accessibilityRole="adjustable"
            accessibilityLabel="Price candlestick chart"
            accessibilityHint="Use increment or decrement to browse candles."
            accessibilityValue={{ text: timestamp.format(new Date(time * 1000)) + ', close ' + usd.format(close) }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={({ nativeEvent }) => {
              const step = nativeEvent.actionName === 'increment' ? 1 : -1;
              const currentIndex = selectedIndex < 0 ? visible.length - 1 : selectedIndex;
              const index = Math.max(0, Math.min(visible.length - 1, currentIndex + step));
              setSelection(visible[index][0]);
            }}
            style={StyleSheet.absoluteFill}
            onPress={({ nativeEvent }) => {
              if (unit <= 0) return;
              const index = Math.max(0, Math.min(visible.length - 1, Math.floor(nativeEvent.locationX / unit)));
              setSelection(index === selectedIndex ? undefined : visible[index][0]);
            }}
          />
        </View>
        <View style={styles.axis} accessible={false} importantForAccessibility="no-hide-descendants">
          {[0, 1, 2, 3, 4].map(index => {
            const y = index * plotHeight / 4;
            return Math.abs(y - cursorY) > 16 && (
              <Text key={index} numberOfLines={1} adjustsFontSizeToFit style={[styles.axisLabel, { top: y - 7 }]}>
                {prices.format(top - index * (top - bottom) / 4)}
              </Text>
            );
          })}
          <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.axisLabel, styles.axisPrice, { top: cursorY - 10, backgroundColor: cursorColor }]}>
            {prices.format(close)}
          </Text>
        </View>
      </View>
      <View style={styles.times} importantForAccessibility="no-hide-descendants">
        {timeTicks.map(index => {
          const timeMs = visible[index][0] * 1000;
          const day = dateOnly.format(timeMs);
          const label = showTimes ? (spansDays ? day + '\n' : '') + clockOnly.format(timeMs) : day;
          return <Text key={index} style={styles.timeLabel}>{label}</Text>;
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  quote: { gap: 2 },
  price: { ...ui.price, fontSize: 33, letterSpacing: -0.8, flexShrink: 1 },
  change: { color: colors.green, backgroundColor: '#1d352f', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, fontWeight: '700', fontSize: 12, fontVariant: ['tabular-nums'] },
  changeDown: { color: colors.red, backgroundColor: '#402b34' },
  chartCard: { borderWidth: 1, borderColor: '#26333d', backgroundColor: '#111a21', borderRadius: 20, paddingTop: 7, paddingHorizontal: 8, paddingBottom: 9, gap: 6 },
  history: { padding: 8, gap: 8 },
  historyPlot: { flexDirection: 'row', gap: 8, marginTop: 8 },
  historyAxis: { justifyContent: 'space-between', alignItems: 'flex-end' },
  flatHistoryAxis: { justifyContent: 'center' },
  periods: { flexDirection: 'row', backgroundColor: '#19242c', borderRadius: 13, paddingHorizontal: 3, gap: 2 },
  period: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  activePeriod: { backgroundColor: '#30463f' },
  periodText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  activePeriodText: { color: colors.green, fontWeight: '800' },
  chartInfo: { paddingHorizontal: 4, paddingVertical: 3, gap: 2 },
  chartDate: { color: colors.text, fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  metrics: { flexDirection: 'row', columnGap: 10, rowGap: 2, flexWrap: 'wrap' },
  metric: { color: colors.muted, fontSize: 11, fontVariant: ['tabular-nums'] },
  metricValue: { color: colors.text, fontWeight: '600' },
  plotRow: { flexDirection: 'row', marginTop: 4 },
  plot: { flex: 1, overflow: 'hidden', borderBottomColor: '#273741', borderBottomWidth: StyleSheet.hairlineWidth },
  horizontal: { position: 'absolute', left: 0, right: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#34444f' },
  vertical: { position: 'absolute', top: 0, bottom: 0, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: '#2c3b44' },
  mark: { position: 'absolute' },
  wick: { width: 1 },
  volume: { opacity: 0.38, bottom: 1 },
  cursor: { borderLeftColor: '#d3e0e9' },
  priceLine: { borderStyle: 'dashed', opacity: 0.8 },
  axis: { width: axisWidth, borderLeftWidth: StyleSheet.hairlineWidth, borderColor: '#34444f' },
  axisLabel: { position: 'absolute', right: 0, left: 4, textAlign: 'right', color: colors.muted, fontSize: 10, fontVariant: ['tabular-nums'] },
  axisPrice: { color: '#111a21', fontWeight: '800', textAlign: 'center', paddingHorizontal: 2, paddingVertical: 3, borderRadius: 5 },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginRight: axisWidth },
  timeLabel: { color: colors.muted, fontSize: 10, fontVariant: ['tabular-nums'], textAlign: 'center' },
  attribution: { paddingHorizontal: 4, gap: 5 },
  placeholder: { justifyContent: 'center', alignItems: 'center', gap: 10, padding: 16 },
});
