import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from './interface';

export const tabs = ['Stocks', 'Watchlist', 'Alerts', 'Wallet'] as const;
export type Tab = typeof tabs[number];

export function BottomTabs({ active, busy, onSelect }: {
  active: Tab;
  busy: boolean;
  onSelect: (tab: Tab) => void;
}) {
  return (
    <View accessibilityRole="tablist" style={styles.bar}>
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
            style={({ pressed }) => [styles.tab, selected && styles.selected, pressed && styles.pressed]}
          >
            <TabIcon tab={tab} color={selected ? colors.green : colors.muted} />
            <Text style={[styles.label, selected && styles.selectedLabel]}>{tab}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function TabIcon({ tab, color }: { tab: Tab; color: string }) {
  const borderColor = { borderColor: color };
  const fill = { backgroundColor: color };
  return (
    <View style={styles.icon} accessible={false} importantForAccessibility="no-hide-descendants">
      {tab === 'Stocks' && (
        <View style={styles.bars}>
          <View style={[styles.barLine, styles.barShort, borderColor]} />
          <View style={[styles.barLine, styles.barMiddle, borderColor]} />
          <View style={[styles.barLine, styles.barTall, borderColor]} />
        </View>
      )}
      {tab === 'Watchlist' && (
        <>
          <View style={[styles.bookmark, borderColor]} />
          <View style={[styles.bookmarkFold, borderColor]} />
        </>
      )}
      {tab === 'Alerts' && (
        <>
          <View style={[styles.bell, borderColor]} />
          <View style={[styles.bellBase, fill]} />
          <View style={[styles.clapper, fill]} />
        </>
      )}
      {tab === 'Wallet' && (
        <>
          <View style={[styles.wallet, borderColor]} />
          <View style={[styles.walletClasp, borderColor]} />
          <View style={[styles.claspDot, fill]} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    marginHorizontal: 12, marginTop: 3, marginBottom: 5, padding: 5, gap: 4,
    flexDirection: 'row', borderRadius: 24, elevation: 5,
    backgroundColor: '#18242c', borderWidth: 1, borderColor: '#31434a',
  },
  tab: {
    flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 4,
    borderRadius: 18, borderWidth: 1, borderColor: 'transparent',
  },
  selected: { backgroundColor: '#253d37', borderColor: '#37584c' },
  pressed: { opacity: 0.72 },
  label: { fontSize: 11, color: colors.muted, fontWeight: '600' },
  selectedLabel: { color: colors.green, fontWeight: '700' },
  icon: { width: 22, height: 20 },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2, paddingBottom: 1 },
  barLine: { width: 4, borderWidth: 1.35, borderRadius: 1.5 },
  barShort: { height: 8 },
  barMiddle: { height: 12 },
  barTall: { height: 17 },
  bookmark: {
    position: 'absolute', top: 2, left: 5, width: 12, height: 13,
    borderWidth: 1.45, borderTopLeftRadius: 3, borderTopRightRadius: 3, borderBottomWidth: 0,
  },
  bookmarkFold: {
    position: 'absolute', top: 12, left: 7, width: 8, height: 8, transform: [{ rotate: '45deg' }],
    borderTopWidth: 1.45, borderLeftWidth: 1.45,
  },
  bell: {
    position: 'absolute', top: 3, left: 5, width: 12, height: 13,
    borderWidth: 1.5, borderBottomWidth: 0, borderTopLeftRadius: 7, borderTopRightRadius: 7,
  },
  bellBase: { position: 'absolute', top: 15, left: 3, width: 16, height: 1.5, borderRadius: 1 },
  clapper: { position: 'absolute', bottom: 0.5, left: 9, width: 4, height: 1.5, borderRadius: 1 },
  wallet: { position: 'absolute', left: 1, top: 4, width: 20, height: 13, borderRadius: 4, borderWidth: 1.45 },
  walletClasp: { position: 'absolute', top: 8, right: 0, width: 8, height: 6, borderRadius: 2, borderWidth: 1.3, backgroundColor: '#213039' },
  claspDot: { position: 'absolute', width: 1.8, height: 1.8, borderRadius: 1, right: 3, top: 10 },
});
