import { useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, I18nManager, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, WatchlistIcon } from './interface';
import { useReduceMotion } from './useReduceMotion';

const marketTabs = ['Stocks', 'Watchlist', 'Alerts'] as const;
const walletTabs = [...marketTabs, 'Wallet'] as const;
export type Tab = typeof walletTabs[number];
const tabGap = 4;
const tabIconSize = 24;
const tabIcons = {
  Stocks: { normal: require('./assets/tab-icons/stocks.png'), active: require('./assets/tab-icons/stocks-active.png') },
  Alerts: { normal: require('./assets/tab-icons/alerts.png'), active: require('./assets/tab-icons/alerts-active.png') },
  Wallet: { normal: require('./assets/tab-icons/wallet.png'), active: require('./assets/tab-icons/wallet-active.png') },
};

export function BottomTabs({ active, busy, showWallet, onSelect }: {
  active: Tab;
  busy: boolean;
  showWallet: boolean;
  onSelect: (tab: Tab) => void;
}) {
  const [rowWidth, setRowWidth] = useState(0);
  const reduceMotion = useReduceMotion();
  const [offset] = useState(() => new Animated.Value(0));
  const [iconScale] = useState(() => new Animated.Value(1));
  const previous = useRef({ active, tabWidth: 0 });
  const tabs: readonly Tab[] = showWallet ? walletTabs : marketTabs;
  const tabWidth = Math.max(0, (rowWidth - tabGap * (tabs.length - 1)) / tabs.length);

  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { active, tabWidth };
    const direction = I18nManager.isRTL ? -1 : 1;
    const target = direction * tabs.indexOf(active) * (tabWidth + tabGap);

    if (reduceMotion || tabWidth === 0 || last.tabWidth !== tabWidth) {
      offset.setValue(target);
      iconScale.setValue(1);
      return;
    }
    if (last.active === active) return;

    iconScale.setValue(0.9);
    const animation = Animated.parallel([
      Animated.timing(offset, { toValue: target, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false }),
      Animated.spring(iconScale, { toValue: 1, stiffness: 460, damping: 20, mass: 0.7, useNativeDriver: true, isInteraction: false }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [active, iconScale, offset, reduceMotion, tabs, tabWidth]);

  return (
    <View style={styles.bar}>
      <View accessibilityRole="tablist" onLayout={event => setRowWidth(event.nativeEvent.layout.width)} style={styles.row}>
        {tabWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            importantForAccessibility="no"
            style={[styles.indicator, styles.selected, { width: tabWidth, transform: [{ translateX: offset }] }]}
          />
        )}
        {tabs.map(tab => {
          const selected = tab === active;
          return (
            <Pressable
              key={tab}
              accessibilityRole="tab"
              accessibilityLabel={tab}
              accessibilityState={{ selected, disabled: busy }}
              disabled={busy}
              onPress={() => onSelect(tab)}
              style={({ pressed }) => [styles.tab, selected && tabWidth === 0 && styles.selected, pressed && styles.pressed]}
            >
              <Animated.View style={{ transform: [{ scale: selected ? iconScale : 1 }] }}>
                <TabIcon tab={tab} selected={selected} />
              </Animated.View>
              <Text style={[styles.label, selected && styles.selectedLabel]}>{tab}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function TabIcon({ tab, selected }: { tab: Tab; selected: boolean }) {
  const color = selected ? colors.green : colors.muted;
  if (tab === 'Watchlist') return <WatchlistIcon color={color} size={tabIconSize} filled={selected} />;

  return (
    <Image
      source={selected ? tabIcons[tab].active : tabIcons[tab].normal}
      style={[styles.icon, { tintColor: color }]}
      fadeDuration={0}
      accessible={false}
      importantForAccessibility="no"
    />
  );
}

const styles = StyleSheet.create({
  bar: {
    marginHorizontal: 12, marginTop: 3, marginBottom: 5, padding: 5,
    borderRadius: 24, elevation: 5,
    backgroundColor: '#18242c', borderWidth: 1, borderColor: '#31434a',
  },
  row: { flexDirection: 'row', gap: tabGap },
  indicator: { position: 'absolute', start: 0, top: 0, bottom: 0, borderRadius: 18, borderWidth: 1 },
  tab: {
    flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 3,
    borderRadius: 18, borderWidth: 1, borderColor: 'transparent',
  },
  selected: { backgroundColor: '#253d37', borderColor: '#37584c' },
  pressed: { opacity: 0.72 },
  label: { fontSize: 11, color: colors.muted, fontWeight: '600' },
  selectedLabel: { color: colors.green, fontWeight: '700' },
  icon: { width: tabIconSize, height: tabIconSize },
});
