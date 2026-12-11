import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { colors } from './interface';
import { StockCardSkeleton } from './MarketBoard';
import { useReduceMotion } from './useReduceMotion';

const candles = [
  { left: 13, bottom: 8, height: 20, body: 8 },
  { left: 31, bottom: 13, height: 28, body: 12 },
  { left: 49, bottom: 21, height: 24, body: 10 },
  { left: 109, bottom: 19, height: 32, body: 14 },
  { left: 127, bottom: 30, height: 29, body: 12 },
  { left: 145, bottom: 38, height: 32, body: 16 },
];

export function StocksLoading() {
  const reduceMotion = useReduceMotion();
  const [phase] = useState(() => new Animated.Value(0));
  const motion = useMemo(() => ({
    gridOpacity: phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.72, 0.96, 0.72] }),
    glowOpacity: phase.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0.32, 0.9, 0.32] }),
    markLift: phase.interpolate({ inputRange: [0, 0.52, 1], outputRange: [0, -4, 0] }),
    candles: candles.map((_, index) => {
      const start = 0.06 + index * 0.105;
      const inputRange = [0, start, start + 0.12, start + 0.3, 1];
      return {
        opacity: phase.interpolate({ inputRange, outputRange: [0.44, 0.44, 1, 0.44, 0.44] }),
        lift: phase.interpolate({ inputRange, outputRange: [0, 0, -5, 0, 0] }),
      };
    }),
  }), [phase]);

  useEffect(() => {
    phase.setValue(0);
    if (reduceMotion) return;
    const animation = Animated.loop(Animated.timing(phase, {
      toValue: 1, duration: 2300, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    animation.start();
    return () => animation.stop();
  }, [phase, reduceMotion]);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading stock prices"
      accessibilityState={{ busy: true }}
      accessibilityLiveRegion="polite"
      pointerEvents="none"
    >
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Animated.View style={[styles.grid, { opacity: motion.gridOpacity }]}>
          {[0, 1, 2].map(row => (
            <View key={row} style={styles.row}>
              <View style={styles.tile}><StockCardSkeleton /></View>
              <View style={styles.tile}><StockCardSkeleton /></View>
            </View>
          ))}
        </Animated.View>
        <View style={styles.panel}>
          <View style={styles.plot}>
            {[16, 40, 64].map(top => <View key={top} style={[styles.rule, { top }]} />)}
            {candles.map(({ left, bottom, height, body }, index) => (
              <Animated.View
                key={left}
                style={[styles.candle, { left, bottom, height, opacity: motion.candles[index].opacity,
                  transform: [{ translateY: motion.candles[index].lift }] }]}
              >
                <View style={styles.wick} />
                <View style={[styles.body, { height: body }]} />
              </Animated.View>
            ))}
            <Animated.View style={[styles.glow, { opacity: motion.glowOpacity }]} />
            <Animated.View style={[styles.mark, { transform: [{ translateY: motion.markLift }] }]}>
              <Image source={require('./assets/tabstocks-bull.png')} resizeMode="contain" style={styles.logo} />
            </Animated.View>
          </View>
          <Text style={styles.caption}>Fetching quotes…</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, minWidth: 0 },
  panel: {
    position: 'absolute', top: 72, alignSelf: 'center', width: 192, maxWidth: '90%',
    gap: 8, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 12,
    borderRadius: 20, borderWidth: 1, borderColor: '#36564c', backgroundColor: '#111f24',
  },
  plot: { width: '100%', maxWidth: 164, height: 76, alignItems: 'center', justifyContent: 'center' },
  rule: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: '#34524a' },
  candle: { position: 'absolute', width: 8, justifyContent: 'center', alignItems: 'center' },
  wick: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: colors.green },
  body: { width: 6, borderRadius: 2, backgroundColor: colors.green },
  glow: { position: 'absolute', width: 68, height: 64, borderRadius: 32, backgroundColor: '#305e50' },
  mark: {
    width: 54, height: 54, alignItems: 'center', justifyContent: 'center',
    borderRadius: 16, borderWidth: 1, borderColor: '#518773', backgroundColor: '#203c35',
  },
  logo: { width: 40, height: 40 },
  caption: { color: '#b5c8c0', fontSize: 13, fontWeight: '600', textAlign: 'center' },
});
