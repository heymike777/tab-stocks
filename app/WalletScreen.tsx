import type { Address } from '@solana/kit';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, Clipboard, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usdcMint, type Stock } from './api';
import { colors, Message, ui } from './interface';
import { displayStockName } from './MarketBoard';
import { Popup } from './Popup';
import { StockLogo } from './StockLogo';
import { readWalletBalances, tokenIcons } from './walletBalances';

const quantity = new Intl.NumberFormat('en-US', { maximumFractionDigits: 9 });
const valueInDollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
type Holdings = { sol: number; tokens: Map<string, number> };

function formattedValue(value: number) {
  return value > 0 && value < 0.01 ? '<$0.01' : valueInDollars.format(value);
}

async function loadHoldings(owner: Address, abortSignal: AbortSignal): Promise<Holdings> {
  const balances = await readWalletBalances(owner, abortSignal, 'finalized');
  const tokens = new Map<string, number>();
  for (const { mint, uiAmountString } of balances.tokens) {
    const amount = Number(uiAmountString);
    if (Number.isFinite(amount) && amount > 0) tokens.set(mint, (tokens.get(mint) ?? 0) + amount);
  }
  return { sol: Number(balances.sol) / 1e9, tokens };
}

type WalletProps = {
  owner?: Address;
  stocks?: Stock[];
  account: ReactNode;
  busy: boolean;
  onOpenStock: (mint: string) => void;
  onBrowseStocks: () => void;
  onDisconnect: () => void;
};

export function WalletScreen({ owner, ...props }: WalletProps) {
  if (owner) return <WalletHoldings key={owner} owner={owner} {...props} />;

  return (
    <View style={styles.hero}>
      <View pointerEvents="none" style={[styles.orbit, styles.orbitOuter]} />
      <View pointerEvents="none" style={[styles.orbit, styles.orbitInner]} />
      <WalletIdentity />
      {props.account}
    </View>
  );
}

function WalletIdentity({ owner, actions }: { owner?: Address; actions?: ReactNode }) {
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed'>();
  const resetCopyStatus = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(resetCopyStatus.current), []);

  function copyAddress() {
    if (!owner) return;
    clearTimeout(resetCopyStatus.current);
    try {
      Clipboard.setString(owner);
    } catch {
      setCopyStatus('failed');
      return;
    }
    setCopyStatus('copied');
    AccessibilityInfo.announceForAccessibility('Wallet address copied');
    resetCopyStatus.current = setTimeout(() => setCopyStatus(undefined), 1800);
  }

  return (
    <>
      <View style={styles.identity}>
        <View style={styles.brand} importantForAccessibility="no-hide-descendants">
          <Image source={require('./assets/tabstocks-bull.png')} resizeMode="contain" style={styles.brandImage} />
        </View>
        <View style={ui.fill}>
          <Text accessibilityRole="header" style={ui.label}>Seeker Wallet</Text>
          {owner && <Text style={styles.address} numberOfLines={1}>{`${owner.slice(0, 6)}…${owner.slice(-6)}`}</Text>}
        </View>
        {owner && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Copy wallet address"
            onPress={copyAddress}
            style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}
          >
            {copyStatus === 'copied' ? <View aria-hidden style={styles.copyCheck} /> : (
              <View aria-hidden style={styles.copyIcon}>
                <View style={[styles.copyPage, styles.copyBack]} />
                <View style={[styles.copyPage, styles.copyFront]} />
              </View>
            )}
          </Pressable>
        )}
        {actions}
      </View>
      {copyStatus === 'failed' && <Message error>Could not copy the wallet address. Try again.</Message>}
    </>
  );
}

function WalletHoldings({ owner, stocks, account, busy, onOpenStock, onBrowseStocks, onDisconnect }:
  Omit<WalletProps, 'owner'> & { owner: Address }) {
  const [holdings, setHoldings] = useState<Holdings>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    setLoading(true);
    setFailed(false);
    loadHoldings(owner, controller.signal).then(result => {
      if (active) setHoldings(result);
    }).catch(() => {
      if (active) setFailed(true);
    }).finally(() => {
      clearTimeout(timeout);
      if (active) setLoading(false);
    });
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [owner, revision]);

  const positions = (stocks ?? []).flatMap(stock => {
    const amount = holdings?.tokens.get(stock.mint);
    if (!amount) return [];
    return [{ stock, amount, value: stock.priceUsd == null ? null : stock.priceUsd * amount }];
  }).sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const quoted = positions.filter(position => position.value !== null);
  const total = quoted.reduce((sum, position) => sum + (position.value ?? 0), 0);
  const portfolioValue = holdings && stocks && (positions.length === 0 || quoted.length > 0) ? formattedValue(total) : '—';

  return (
    <View style={styles.wallet}>
      <View style={styles.hero}>
        <View pointerEvents="none" style={[styles.orbit, styles.orbitOuter]} />
        <View pointerEvents="none" style={[styles.orbit, styles.orbitInner]} />
        <WalletIdentity owner={owner} actions={<WalletActions busy={busy} onDisconnect={onDisconnect} />} />
        <View style={styles.summary}>
          <Text style={styles.summaryLabel}>Stock portfolio</Text>
          <Text style={styles.portfolioValue} accessibilityLabel={`Stock portfolio value: ${portfolioValue}`}
            numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>
            {portfolioValue}
          </Text>
          {holdings && positions.length > quoted.length && <Text style={ui.detail}>Some positions have no market price.</Text>}
        </View>
        {account}
      </View>

      <View style={styles.group}>
        <View style={ui.between}>
          <Text accessibilityRole="header" style={ui.heading}>Balances</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Refresh balances" accessibilityState={{ disabled: loading }}
            disabled={loading} onPress={() => setRevision(value => value + 1)}
            style={({ pressed }) => [styles.pill, pressed && styles.pressed]}>
            {loading ? <ActivityIndicator size="small" color={colors.green} /> : <Text style={styles.controlLabel}>Refresh</Text>}
          </Pressable>
        </View>
        {failed && <Message error>{holdings ? 'Showing the last balances. Refresh to try again.' : 'Could not load balances. Refresh to try again.'}</Message>}
        {loading && !holdings && <Message>Loading balances…</Message>}
        {holdings && (
          <View style={styles.list}>
            <BalanceRow symbol="SOL" name="Solana" amount={holdings.sol} />
            <BalanceRow symbol="USDC" name="USD Coin" amount={holdings.tokens.get(usdcMint) ?? 0} divider />
          </View>
        )}
      </View>

      {holdings && (
        <View style={styles.group}>
          <Text accessibilityRole="header" style={ui.heading}>Positions</Text>
          {!stocks ? <Message>Waiting for market data…</Message> : positions.length === 0 ? (
            <View style={[styles.list, styles.empty]}>
              <Text style={ui.label}>No stock or ETF positions yet</Text>
              <Pressable accessibilityRole="button" onPress={onBrowseStocks}
                style={({ pressed }) => [styles.inlineAction, pressed && styles.pressed]}>
                <Text style={styles.controlLabel}>Browse stocks</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.list}>
              {positions.map(({ stock, amount, value }, index) => (
                <Pressable key={stock.mint} accessibilityRole="button" onPress={() => onOpenStock(stock.mint)}
                  style={({ pressed }) => [styles.asset, index > 0 && styles.divider, pressed && styles.pressed]}>
                  <StockLogo stock={stock} large />
                  <View style={ui.fill}>
                    <Text style={ui.label} numberOfLines={1}>{stock.ticker}</Text>
                    <Text style={ui.detail} numberOfLines={1}>{displayStockName(stock)}{stock.issuer ? ' · ' + stock.issuer : ''}</Text>
                  </View>
                  <View style={styles.amount}>
                    <Text style={styles.assetValue} numberOfLines={1} adjustsFontSizeToFit>{value == null ? '—' : formattedValue(value)}</Text>
                    <Text style={ui.detail} numberOfLines={1}>{quantity.format(amount)} tokens</Text>
                  </View>
                  <View aria-hidden style={styles.chevron} />
                </Pressable>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function WalletActions({ busy, onDisconnect }: Pick<WalletProps, 'busy' | 'onDisconnect'>) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Wallet options"
        accessibilityState={{ expanded: open, disabled: busy }} disabled={busy} onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.optionsButton, pressed && styles.pressed]}>
        <View aria-hidden style={styles.dots}>
          <View style={styles.dot} />
          <View style={styles.dot} />
          <View style={styles.dot} />
        </View>
      </Pressable>
      {open && (
        <Popup placement="bottom" onClose={() => setOpen(false)} panelStyle={{
          marginLeft: insets.left + 16,
          marginRight: insets.right + 16,
          marginBottom: Math.max(insets.bottom, 8),
        }}>
          {dismiss => (
            <View style={styles.optionsMenu}>
              <Pressable accessibilityRole="button" accessibilityLabel="Disconnect"
                accessibilityHint="Disconnects Seeker and removes the saved wallet from TabStocks"
                disabled={busy} onPress={() => {
                  setOpen(false);
                  onDisconnect();
                }} style={({ pressed }) => [styles.option, styles.disconnectOption, pressed && styles.pressed]}>
                <Text style={[ui.label, styles.disconnectText]}>Disconnect</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Cancel wallet options" onPress={dismiss}
                style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
                <Text style={ui.label}>Cancel</Text>
              </Pressable>
            </View>
          )}
        </Popup>
      )}
    </>
  );
}

function BalanceRow({ symbol, name, amount, divider }: { symbol: 'SOL' | 'USDC'; name: string; amount: number; divider?: boolean }) {
  return (
    <View style={[styles.asset, divider && styles.divider]}>
      <Image source={tokenIcons[symbol]} accessible={false} importantForAccessibility="no" style={styles.tokenIcon} />
      <View style={ui.fill}>
        <Text style={ui.label}>{name}</Text>
        <Text style={ui.detail}>{symbol}</Text>
      </View>
      <Text style={[styles.assetValue, styles.balanceAmount]} numberOfLines={1} adjustsFontSizeToFit>{quantity.format(amount)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wallet: { gap: 16 },
  hero: { padding: 18, gap: 16, borderRadius: 24, overflow: 'hidden', backgroundColor: '#152923', borderWidth: 1, borderColor: '#315046' },
  orbit: { position: 'absolute', right: -54, bottom: -96, borderWidth: 1, borderColor: '#7de7bc20' },
  orbitOuter: { width: 256, height: 256, borderRadius: 128 },
  orbitInner: { width: 216, height: 216, borderRadius: 108, right: -34, bottom: -76 },
  identity: { ...ui.row, gap: 12 },
  brand: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#28463c' },
  brandImage: { width: 26, height: 26, tintColor: colors.green },
  address: { ...ui.detail, marginTop: 2, fontFamily: 'monospace' },
  summary: { gap: 2 },
  summaryLabel: { ...ui.detail, color: '#b2c7bd', fontWeight: '600' },
  portfolioValue: { ...ui.price, fontSize: 44, lineHeight: 52, letterSpacing: -1.6 },
  group: { gap: 8 },
  pill: { minHeight: 44, minWidth: 76, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.panel },
  copyButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: '#365347', backgroundColor: '#253d34' },
  copyIcon: { width: 20, height: 20 },
  copyPage: { position: 'absolute', width: 11, height: 13, borderRadius: 2, borderWidth: 1.5, borderColor: colors.green },
  copyBack: { top: 1, left: 2 },
  copyFront: { top: 6, left: 7, backgroundColor: '#253d34' },
  copyCheck: { width: 7, height: 13, borderRightWidth: 2, borderBottomWidth: 2, borderColor: colors.green, transform: [{ rotate: '45deg' }], marginTop: -3 },
  controlLabel: { color: colors.green, fontWeight: '700', fontSize: 13 },
  pressed: { opacity: 0.65 },
  list: { backgroundColor: colors.panel, borderRadius: 18, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  asset: { ...ui.row, minHeight: 66, paddingHorizontal: 14, paddingVertical: 10 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  assetValue: { ...ui.label, fontSize: 16, fontVariant: ['tabular-nums'] },
  balanceAmount: { flexShrink: 1, maxWidth: '48%', textAlign: 'right' },
  amount: { alignItems: 'flex-end', flexShrink: 1, maxWidth: '42%' },
  chevron: { width: 6, height: 6, borderTopWidth: 1.5, borderRightWidth: 1.5, borderColor: colors.muted, transform: [{ rotate: '45deg' }] },
  tokenIcon: { width: 40, height: 40, borderRadius: 20 },
  empty: { paddingTop: 16, paddingHorizontal: 14, alignItems: 'flex-start' },
  inlineAction: { justifyContent: 'center', minHeight: 44 },
  optionsButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  dots: { flexDirection: 'row', gap: 4 },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.muted },
  optionsMenu: { backgroundColor: colors.panel, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 8, gap: 4 },
  option: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingHorizontal: 12 },
  disconnectOption: { backgroundColor: '#35272e' },
  disconnectText: { color: colors.red },
});
