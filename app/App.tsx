import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, FlatList, Platform, Pressable, RefreshControl, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native';
import { AlertForm, AlertList } from './AlertForm';
import { api, ApiError, type AlertInput, type MarketSnapshot, type PriceAlert, type Stock } from './api';
import { BottomTabs, type Tab } from './BottomTabs';
import { revokeNotificationRegistration } from './firebaseRuntime';
import { Action, Attribution, colors, errorMessage, Message, ui } from './interface';
import { LegalLinks } from './LegalLinks';
import { BoardHeader, filterStocks, type MarketCategory, type MarketProvider, StockCard } from './MarketBoard';
import { MarketChart } from './Markets';
import { Notifications } from './Notifications';
import { TradeBar, TradeSheet } from './StockTrade';
import { Trade, type TradeSide } from './Trade';
import { connectWallet, disconnectWallet, seekerAvailable, signWalletMessage, type WalletSession } from './wallet';

type SeekerAvailability = 'checking' | 'available' | 'unavailable' | 'error';

export default function App() {
  const [tab, setTab] = useState<Tab>('Stocks');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<MarketCategory>('All');
  const [provider, setProvider] = useState<MarketProvider>();
  const [selectedMint, setSelectedMint] = useState<string>();
  const [tradeSide, setTradeSide] = useState<TradeSide>();
  const [alertOpen, setAlertOpen] = useState(false);
  const [market, setMarket] = useState<MarketSnapshot>();
  const [marketError, setMarketError] = useState('');
  const [marketLoading, setMarketLoading] = useState(true);
  const [marketVersion, setMarketVersion] = useState(0);

  const [session, setSession] = useState<WalletSession>();
  const [token, setToken] = useState<string>();
  const [seeker, setSeeker] = useState<SeekerAvailability>('checking');
  const [seekerRetry, setSeekerRetry] = useState(0);
  const [pending, setPending] = useState('');
  const [actionError, setActionError] = useState('');
  const inFlight = useRef(false);
  const scroll = useRef<FlatList<Stock>>(null);

  const [watchlist, setWatchlist] = useState<string[]>();
  const [alerts, setAlerts] = useState<PriceAlert[]>();
  const [accountError, setAccountError] = useState('');
  const [accountVersion, setAccountVersion] = useState(0);
  const [deviceToken, setDeviceToken] = useState<string>();
  const [deviceStatus, setDeviceStatus] = useState('');
  const registeredDevice = useRef<string | undefined>(undefined);
  const deviceQueue = useRef(Promise.resolve());
  const disconnecting = useRef(false);
  const selectedStock = market?.stocks.find(item => item.mint === selectedMint);

  useEffect(() => {
    scroll.current?.scrollToOffset({ offset: 0, animated: false });
  }, [selectedMint, tab]);

  useEffect(() => {
    if (!selectedMint) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!inFlight.current) setSelectedMint(undefined);
      return true;
    });
    return () => subscription.remove();
  }, [selectedMint]);

  const refreshMarkets = useCallback(() => {
    setMarketLoading(true);
    setMarketError('');
    setMarketVersion(value => value + 1);
  }, []);

  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') refreshMarkets();
    });
    return () => listener.remove();
  }, [refreshMarkets]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let revision = 0;
    function checkSeeker() {
      const request = ++revision;
      seekerAvailable().then(available => {
        if (request === revision) setSeeker(available ? 'available' : 'unavailable');
      }).catch(() => {
        if (request === revision) setSeeker('error');
      });
    }
    checkSeeker();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') checkSeeker();
    });
    return () => { revision++; listener.remove(); };
  }, [seekerRetry]);

  useEffect(() => {
    let active = true;
    api.markets().then(result => { if (active) setMarket(result); })
      .catch(error => { if (active) setMarketError(errorMessage(error)); })
      .finally(() => { if (active) setMarketLoading(false); });
    return () => { active = false; };
  }, [marketVersion]);

  const openAsset = useCallback((mint: string) => {
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return;
    setActionError('');
    setTradeSide(undefined);
    setAlertOpen(false);
    setSelectedMint(mint);
  }, []);

  const requireSignIn = useCallback(() => {
    setToken(undefined);
    setWatchlist(undefined);
    setAlerts(undefined);
    setActionError('Your session expired. Sign in again.');
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    Promise.allSettled([api.watchlist(token), api.alerts(token)]).then(([saved, priceAlerts]) => {
      if (!active) return;
      const errors = [saved, priceAlerts].flatMap(result => result.status === 'rejected' ? [result.reason] : []);
      if (errors.some(error => error instanceof ApiError && error.status === 401)) {
        requireSignIn();
        return;
      }
      if (saved.status === 'fulfilled') setWatchlist(saved.value.mints);
      if (priceAlerts.status === 'fulfilled') setAlerts(priceAlerts.value.alerts);
      setAccountError(errors.length ? errorMessage(errors[0]) : '');
    });
    return () => { active = false; };
  }, [token, accountVersion, requireSignIn]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    deviceQueue.current = deviceQueue.current.then(async () => {
      if (!active || disconnecting.current) return;
      const previous = registeredDevice.current;
      if (deviceToken) {
        setDeviceStatus('Syncing this device…');
        await api.device(token, deviceToken, 'PUT');
      }
      if (previous && previous !== deviceToken) await api.device(token, previous, 'DELETE');
      registeredDevice.current = deviceToken;
      if (active) setDeviceStatus(deviceToken ? 'Price alerts will be sent to this device.' : '');
    }).catch(error => {
      if (!active) return;
      if (error instanceof ApiError && error.status === 401) requireSignIn();
      else setDeviceStatus('Could not sync notifications. Retry from Alerts.');
    });
    return () => { active = false; };
  }, [token, deviceToken, accountVersion, requireSignIn]);

  async function run(action: () => Promise<void>, label: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(label);
    setActionError('');
    try {
      await action();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && token) requireSignIn();
      else setActionError(errorMessage(error));
    } finally {
      inFlight.current = false;
      setPending('');
    }
  }

  async function signIn(walletSession: WalletSession) {
    const challenge = await api.challenge(walletSession.address);
    const signature = await signWalletMessage(walletSession, challenge.message);
    const verified = await api.verify(challenge.challenge, signature);
    if (verified.wallet !== walletSession.address || !verified.token) throw new Error('The server could not verify this wallet.');
    setAccountError('');
    setToken(verified.token);
  }

  function connect() {
    run(async () => {
      const connected = await connectWallet();
      setSession(connected);
      setPending('Approve the sign-in message in Seeker Wallet…');
      await signIn(connected);
    }, 'Connecting to Seeker Wallet…');
  }

  async function disconnect() {
    if (!session) return;
    disconnecting.current = true;
    try {
      await deviceQueue.current;
      if (token) {
        const devices = [...new Set([registeredDevice.current, deviceToken])];
        for (const device of devices) {
          if (device) await api.device(token, device, 'DELETE');
        }
      } else if (registeredDevice.current) {
        await revokeNotificationRegistration();
        setDeviceToken(undefined);
      }
      registeredDevice.current = undefined;
      setDeviceStatus('');
      setToken(undefined);
      setWatchlist(undefined);
      setAlerts(undefined);
      setAccountError('');
      setSession(undefined);
      await disconnectWallet();
    } finally {
      disconnecting.current = false;
    }
  }

  function save(mint: string) {
    if (!token || !watchlist) return;
    const updated = watchlist.includes(mint) ? watchlist.filter(item => item !== mint) : [...watchlist, mint];
    run(async () => { setWatchlist((await api.saveWatchlist(token, updated)).mints); }, 'Saving watchlist…');
  }

  function createAlert(input: AlertInput) {
    if (!token || !alerts) return;
    run(async () => {
      const created = await api.createAlert(token, input);
      setAlerts(previous => [created, ...(previous ?? [])]);
      setTab('Alerts');
      setSelectedMint(undefined);
    }, 'Creating alert…');
  }

  function removeAlert(id: string) {
    if (!token) return;
    run(async () => {
      await api.deleteAlert(token, id);
      setAlerts(previous => previous?.filter(item => item.id !== id));
    }, 'Removing alert…');
  }

  function retryAccount() {
    setAccountError('');
    setAccountVersion(value => value + 1);
  }

  const busy = Boolean(pending);
  const stocksTab = !selectedMint && tab === 'Stocks';
  const watchlistTab = !selectedMint && tab === 'Watchlist';
  const alertTab = !selectedMint && tab === 'Alerts';
  const walletTab = !selectedMint && tab === 'Wallet';
  const showsQuotes = stocksTab || watchlistTab || Boolean(selectedMint);
  const cards = useMemo(() => {
    const stocks = market?.stocks ?? [];
    if (stocksTab) return filterStocks(stocks, query, category, provider);
    if (watchlistTab && token && watchlist) return stocks.filter(item => watchlist.includes(item.mint));
    return [];
  }, [category, market, provider, query, stocksTab, token, watchlist, watchlistTab]);

  useEffect(() => {
    if (!showsQuotes) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' && !inFlight.current) setMarketVersion(value => value + 1);
    }, 45000);
    return () => clearInterval(timer);
  }, [showsQuotes]);

  function selectTab(next: Tab) {
    setSelectedMint(undefined);
    setTradeSide(undefined);
    setTab(next);
    setActionError('');
  }

  function closeTrade() {
    if (inFlight.current) return false;
    setTradeSide(undefined);
    setActionError('');
  }

  const walletEntry = (
    <>
      {!session && (Platform.OS !== 'android' || seeker === 'unavailable') && (
        <Message>To connect a wallet, open TabStocks on a Solana Mobile Seeker with its wallet set up.</Message>
      )}
      {!session && Platform.OS === 'android' && seeker === 'checking' && <Message>Checking Seeker Connect…</Message>}
      {!session && Platform.OS === 'android' && seeker === 'error' && (
        <>
          <Message error>Could not check Seeker Wallet.</Message>
          <Action label="Retry Seeker Connect" onPress={() => {
            setSeeker('checking');
            setSeekerRetry(value => value + 1);
          }} />
        </>
      )}
      {!session && Platform.OS === 'android' && seeker === 'available' && (
        <SeekerConnectButton theme="dark" style={styles.seeker} enabled={!busy} onPress={connect} />
      )}
      {session && !token && (
        <SeekerConnectButton
          variant="sign-in"
          theme="dark"
          style={styles.seeker}
          enabled={!busy && seeker === 'available'}
          onPress={() => run(() => signIn(session), 'Waiting for Seeker Wallet signature…')}
        />
      )}
    </>
  );

  return (
    <SafeAreaProvider>
      <SafeAreaView style={ui.screen}>
        <StatusBar barStyle="light-content" />
        {!tradeSide && (pending || actionError) ? (
          <View style={styles.status}>
            <Message error={Boolean(actionError)}>{actionError || pending}</Message>
          </View>
        ) : null}
        {selectedMint && (
          <View style={styles.detailHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'Back to ' + tab}
              disabled={busy}
              onPress={() => setSelectedMint(undefined)}
              style={styles.back}
            >
              <View style={styles.chevron} />
            </Pressable>
            <View style={ui.fill}>
              <Text accessibilityRole="header" style={styles.ticker}>{selectedStock?.ticker ?? 'Stock'}</Text>
              {selectedStock && (
                <Text numberOfLines={1} style={ui.detail}>{selectedStock.name}{selectedStock.issuer ? ' · ' + selectedStock.issuer : ''}</Text>
              )}
            </View>
          </View>
        )}
        <FlatList
          ref={scroll}
          data={cards}
          numColumns={2}
          initialNumToRender={12}
          keyExtractor={stock => stock.mint}
          contentContainerStyle={ui.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={showsQuotes
            ? <RefreshControl refreshing={marketLoading && Boolean(market)} onRefresh={refreshMarkets} tintColor={colors.green} colors={[colors.green]} />
            : undefined}
          renderItem={({ item, index }) => (
            <View style={[styles.tile, index % 2 === 0 ? styles.leftTile : styles.rightTile]}>
              <StockCard stock={item} onOpen={openAsset} />
            </View>
          )}
          ListHeaderComponent={
            <View style={styles.sections}>
              {stocksTab ? (
                <BoardHeader
                  snapshot={market}
                  query={query}
                  category={category}
                  provider={provider}
                  count={cards.length}
                  onSearch={setQuery}
                  onCategory={setCategory}
                  onProvider={setProvider}
                />
              ) : !selectedMint && <Text accessibilityRole="header" style={ui.title}>{tab}</Text>}

              {(stocksTab || watchlistTab || selectedMint) && marketError ? (
                <View style={ui.section}>
                  <Message error>{market ? 'Showing the last available prices. ' : ''}{marketError}</Message>
                  <Action label="Retry market data" onPress={refreshMarkets} />
                </View>
              ) : null}
              {stocksTab && !market && !marketError && <Message>Loading stocks…</Message>}
              {stocksTab && market && cards.length === 0 && (
                <View style={ui.section}>
                  <Message>No stocks match your search and filters.</Message>
                  <Action label="Reset filters" onPress={() => { setQuery(''); setCategory('All'); setProvider(undefined); }} />
                </View>
              )}
              {token && accountError && !stocksTab && (
                <View style={ui.section}>
                  <Message error>{accountError}</Message>
                  <Action label="Retry wallet data" onPress={retryAccount} />
                </View>
              )}

              {selectedMint && (
                selectedStock && market ? (
                  <View key={selectedMint} style={styles.sections}>
                    <MarketChart stock={selectedStock} snapshot={market} version={marketVersion} />
                    {token && session && (
                      <>
                        <View style={ui.wrap}>
                          <Action
                            label={watchlist?.includes(selectedStock.mint) ? 'Remove from watchlist' : 'Save to watchlist'}
                            disabled={busy || !watchlist}
                            onPress={() => save(selectedStock.mint)}
                          />
                          {alerts && (
                            <Action label={alertOpen ? 'Hide alert form' : 'Set price alert'} disabled={busy} onPress={() => setAlertOpen(value => !value)} />
                          )}
                        </View>
                        {alerts && alertOpen && <AlertForm mint={selectedStock.mint} pending={busy} onCreate={createAlert} />}
                      </>
                    )}
                  </View>
                ) : <Message>{market ? 'This asset is unavailable in the current catalog.' : 'Loading the alert’s asset…'}</Message>
              )}

              {watchlistTab && (
                token ? watchlist && market && cards.length === 0 && (
                  <View style={ui.section}>
                    <Message>Your watchlist is empty.</Message>
                    <Action label="Browse stocks" onPress={() => selectTab('Stocks')} />
                  </View>
                ) : (
                  <View style={ui.section}>
                    <Message>Connect Seeker Wallet to view your watchlist.</Message>
                    <Action label="Open Wallet" onPress={() => selectTab('Wallet')} />
                  </View>
                )
              )}

              {alertTab && (token && alerts ? (
                <AlertList alerts={alerts} stocks={market?.stocks ?? []} pending={busy} onOpen={openAsset} onDelete={removeAlert} />
              ) : token ? <Message>Loading your alerts…</Message> : (
                <View style={ui.section}>
                  <Message>Connect Seeker Wallet to manage price alerts.</Message>
                  <Action label="Open Wallet" onPress={() => selectTab('Wallet')} />
                </View>
              ))}

              {walletTab && (
                <View style={ui.section}>
                  <Text style={ui.heading}>Seeker Wallet</Text>
                  {session && <Text selectable style={ui.detail}>{session.address}</Text>}
                  {walletEntry}
                  {session && <Action label="Disconnect" disabled={busy} onPress={() => run(disconnect, 'Disconnecting…')} />}
                </View>
              )}

              {walletTab && Platform.OS === 'android' && <LegalLinks />}

              <Notifications visible={alertTab} onToken={setDeviceToken} onOpenAsset={openAsset} />
              {alertTab && token && deviceStatus ? <Message>{deviceStatus}</Message> : null}
              {alertTab && token && deviceStatus.startsWith('Could not') && (
                <Action label="Retry notifications sync" onPress={retryAccount} />
              )}
            </View>
          }
          ListFooterComponent={market && watchlistTab && cards.length > 0 ? (
            <View style={styles.attribution}><Attribution source={market.source} /></View>
          ) : undefined}
        />
        {selectedStock && (
          <TradeBar disabled={busy} onTrade={side => {
            setActionError('');
            setTradeSide(side);
          }} />
        )}
        {!selectedMint && <BottomTabs active={tab} busy={busy} onSelect={selectTab} />}
        {selectedStock && tradeSide && (
          <TradeSheet side={tradeSide} ticker={selectedStock.ticker} tradeLayout={Boolean(session && token)}
            disabled={busy} onClose={closeTrade}>
            {(actionError || pending) && (
              <View style={ui.content}><Message error={Boolean(actionError)}>{actionError || pending}</Message></View>
            )}
            {session && token ? (
              <Trade key={session.address + selectedStock.mint + tradeSide}
                stock={selectedStock} side={tradeSide} session={session} token={token} pending={busy}
                run={run} onEdit={() => setActionError('')} onSessionExpired={requireSignIn} />
            ) : <View style={ui.section}>{walletEntry}</View>}
          </TradeSheet>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  sections: { gap: 12, marginBottom: 8 },
  detailHeader: { ...ui.row, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 4 },
  back: { height: 44, width: 44, borderRadius: 13, backgroundColor: colors.panel, justifyContent: 'center', alignItems: 'center' },
  chevron: { width: 10, height: 10, marginLeft: 4, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: colors.text, transform: [{ rotate: '45deg' }] },
  ticker: { color: colors.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  seeker: { height: 56 },
  status: { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.panel },
  tile: { width: '50%', marginBottom: 8 },
  leftTile: { paddingRight: 4 },
  rightTile: { paddingLeft: 4 },
  attribution: { paddingVertical: 4 },
});
