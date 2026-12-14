import AsyncStorage from '@react-native-async-storage/async-storage';
import { isAddress, type Address } from '@solana/kit';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, FlatList, Keyboard, Linking, Platform, Pressable, RefreshControl, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ScreenStack, ScreenStackItem } from 'react-native-screens';
import { AddAlertIcon, AlertComposer, AlertList } from './AlertForm';
import { api, ApiError, type AlertInput, type MarketSnapshot, type PriceAlert, type Stock } from './api';
import { BottomTabs, type Tab } from './BottomTabs';
import { Action, Attribution, colors, errorMessage, Message, ui, WatchlistIcon } from './interface';
import { BoardHeader, defaultMarketFilters, displayStockName, marketCards, type MarketCard, type MarketFilters, StockCard } from './MarketBoard';
import { MarketChart } from './Markets';
import { Notifications } from './Notifications';
import { ProviderPicker } from './ProviderPicker';
import { track, trackScreen, useAnalyticsPreference } from './analytics';
import { AnalyticsSetting } from './AnalyticsOptions';
import { StocksLoading } from './StocksLoading';
import { StockQuickActions, StockSheet, TradeBar, tradeLabels } from './StockTrade';
import { Trade, type TradeSide } from './Trade';
import { useGuestAlerts } from './useGuestAlerts';
import { useReduceMotion } from './useReduceMotion';
import { useWatchlist } from './useWatchlist';
import { connectWallet, disconnectWallet, restoreWalletAddress, seekerAvailable, signWalletMessage, type WalletSession } from './wallet';
import { WalletScreen } from './WalletScreen';

type SeekerAvailability = 'checking' | 'available' | 'unavailable' | 'error';
type OpenStockSheet = { stock: Stock; mode: 'actions' | TradeSide };
const hiddenHeader = { hidden: true };
const savedWalletKey = 'tabstocks.seeker.walletAddress.v1';
const forgottenWallet = 'forgotten';

export default function App({ initialAlertMint }: { initialAlertMint?: string } = {}) {
  const [tab, setTab] = useState<Tab>('Stocks');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<MarketFilters>(defaultMarketFilters);
  const [selectedMint, setSelectedMint] = useState<string>();
  const [linkedMint, setLinkedMint] = useState(initialAlertMint);
  const [stockSheet, setStockSheet] = useState<OpenStockSheet>();
  const [providerChoice, setProviderChoice] = useState<{ key: string; mode: 'detail' | 'actions' }>();
  const [alertComposer, setAlertComposer] = useState<{ stock?: Stock }>();
  const [guestAlertsRequested, setGuestAlertsRequested] = useState(false);
  const [market, setMarket] = useState<MarketSnapshot>();
  const [marketError, setMarketError] = useState('');
  const [marketRefreshing, setMarketRefreshing] = useState(false);
  const [marketVersion, setMarketVersion] = useState(0);
  const marketRequest = useRef({ pending: true, manual: false, hasSnapshot: false });

  const [session, setSession] = useState<WalletSession>();
  const [token, setToken] = useState<string>();
  const [savedWalletAddress, setSavedWalletAddress] = useState<Address>();
  const [walletLoading, setWalletLoading] = useState(Platform.OS === 'android');
  const [walletStorageError, setWalletStorageError] = useState('');
  const [seeker, setSeeker] = useState<SeekerAvailability>('checking');
  const [seekerRetry, setSeekerRetry] = useState(0);
  const [pending, setPending] = useState('');
  const [actionError, setActionError] = useState('');
  const inFlight = useRef(false);
  const scroll = useRef<FlatList<MarketCard>>(null);
  const reduceMotion = useReduceMotion();
  const analytics = useAnalyticsPreference();
  const analyticsEnabled = analytics.preference === 'enabled';

  const [alerts, setAlerts] = useState<PriceAlert[]>();
  const [accountError, setAccountError] = useState('');
  const [accountVersion, setAccountVersion] = useState(0);
  const [alertsVersion, setAlertsVersion] = useState(0);
  const alertGeneration = useRef(0);
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [deviceToken, setDeviceToken] = useState<string>();
  const [deviceStatus, setDeviceStatus] = useState('');
  const registeredDevice = useRef<string | undefined>(undefined);
  const deviceQueue = useRef(Promise.resolve());
  const isAndroid = Platform.OS === 'android';
  const nativeStack = Platform.OS === 'ios';
  const { token: alertToken, error: guestAlertError, retry: retryGuestAlerts } = useGuestAlerts(guestAlertsRequested);
  const inlineMint = nativeStack ? undefined : selectedMint;
  const inlineDetail = Boolean(inlineMint);
  const selectedStock = market?.stocks.find(item => item.mint === selectedMint);
  const seekerReady = isAndroid && seeker === 'available';
  const portfolioAddress = session?.address ?? savedWalletAddress;
  const tradeSide = stockSheet?.mode === 'actions' ? undefined : stockSheet?.mode;
  const screen = tradeSide ? 'Trade' : stockSheet ? 'Stock quick actions' : providerChoice ? 'Stock provider picker' : alertComposer ? 'New price alert' : selectedMint ? 'Stock detail' : tab;
  const ticker = selectedStock?.ticker;
  const assetType = selectedStock?.assetType;
  const hasSearch = Boolean(query.trim());

  useEffect(() => {
    if (analyticsEnabled) trackScreen(screen);
  }, [analyticsEnabled, screen, selectedMint]);

  useEffect(() => {
    if (analyticsEnabled && ticker && /^[a-z0-9._ -]{1,24}$/i.test(ticker)) {
      track('stock_opened', { ticker, asset_type: assetType === 'stock' || assetType === 'etf' ? assetType : 'other' });
    }
  }, [analyticsEnabled, assetType, selectedMint, ticker]);

  useEffect(() => {
    if (analyticsEnabled && hasSearch) track('stock_search_started');
  }, [analyticsEnabled, hasSearch]);

  useEffect(() => {
    scroll.current?.scrollToOffset({ offset: 0, animated: false });
  }, [inlineMint, tab]);

  const closeAsset = useCallback(() => {
    if (inFlight.current) return;
    setAlertComposer(undefined);
    setSelectedMint(undefined);
  }, []);

  useEffect(() => {
    if (!isAndroid || !selectedMint) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeAsset();
      return true;
    });
    return () => subscription.remove();
  }, [closeAsset, isAndroid, selectedMint]);

  const requestMarketRefresh = useCallback(() => {
    if (marketRequest.current.pending) return;
    marketRequest.current.pending = true;
    setMarketVersion(value => value + 1);
  }, []);

  const refreshMarketsManually = useCallback(() => {
    marketRequest.current.manual = true;
    setMarketRefreshing(true);
    setMarketError('');
    requestMarketRefresh();
  }, [requestMarketRefresh]);

  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') requestMarketRefresh();
    });
    return () => listener.remove();
  }, [requestMarketRefresh]);

  useEffect(() => {
    if (!isAndroid) return;
    let active = true;

    async function loadWalletAddress() {
      const saved = await AsyncStorage.getItem(savedWalletKey);
      if (!active) return;
      // Only a missing entry needs migration from Seeker's cache.
      if (saved !== null) {
        if (isAddress(saved)) setSavedWalletAddress(saved);
        return;
      }

      const cached = await restoreWalletAddress().catch(() => undefined);
      if (!active || !cached) return;
      setSavedWalletAddress(cached);
      await AsyncStorage.setItem(savedWalletKey, cached).catch(() => {
        if (active) setWalletStorageError('Could not save this wallet address on this device.');
      });
    }

    loadWalletAddress().catch(() => {
      if (active) setWalletStorageError('Could not load the saved wallet address.');
    }).finally(() => {
      if (active) setWalletLoading(false);
    });

    return () => { active = false; };
  }, [isAndroid]);

  useEffect(() => {
    if (!isAndroid) return;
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
  }, [isAndroid, seekerRetry]);

  useEffect(() => {
    let active = true;
    api.markets().then(result => {
      if (!active) return;
      marketRequest.current.hasSnapshot = true;
      setMarket(result);
      setMarketError('');
    }).catch(error => {
      const { manual, hasSnapshot } = marketRequest.current;
      if (active && (manual || !hasSnapshot)) setMarketError(errorMessage(error));
    }).finally(() => {
      if (!active) return;
      marketRequest.current.pending = false;
      marketRequest.current.manual = false;
      setMarketRefreshing(false);
    });
    return () => { active = false; };
  }, [marketVersion]);

  const openAsset = useCallback((mint: string) => {
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return;
    Keyboard.dismiss();
    setActionError('');
    setStockSheet(undefined);
    setProviderChoice(undefined);
    setAlertComposer(undefined);
    setSelectedMint(mint);
  }, []);

  const openQuickActions = useCallback((stock: Stock) => {
    if (inFlight.current) return;
    Keyboard.dismiss();
    setActionError('');
    setStockSheet({ stock, mode: 'actions' });
    track('stock_quick_actions_opened');
  }, []);

  const openMarketCard = useCallback((stock: Stock, group?: MarketCard) => {
    if (!group) return openAsset(stock.mint);
    Keyboard.dismiss();
    setProviderChoice({ key: group.key, mode: 'detail' });
  }, [openAsset]);

  const openMarketActions = useCallback((stock: Stock, group?: MarketCard) => {
    if (inFlight.current) return;
    if (!group) return openQuickActions(stock);
    Keyboard.dismiss();
    setProviderChoice({ key: group.key, mode: 'actions' });
  }, [openQuickActions]);

  useEffect(() => {
    let active = true;
    let receivedWidgetURL = false;
    function openWidgetURL(url: string | null | undefined) {
      const mint = url?.match(/^tabstocks:\/\/stock\/([1-9A-HJ-NP-Za-km-z]{32,44})$/)?.[1];
      if (!mint) return;
      receivedWidgetURL = true;
      setLinkedMint(mint);
    }
    const subscription = Linking.addEventListener('url', ({ url }) => openWidgetURL(url));
    Linking.getInitialURL().then(url => {
      if (active && !receivedWidgetURL) openWidgetURL(url);
    }).catch(() => {});
    return () => { active = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    if (!linkedMint || pending) return;
    openAsset(linkedMint);
    setLinkedMint(undefined);
  }, [linkedMint, openAsset, pending]);

  const requireSignIn = useCallback(() => {
    setToken(undefined);
    setActionError('Your session expired. Sign in again.');
  }, []);
  const { mints: watchlist, error: watchlistError, refresh: refreshWatchlist, toggle: toggleWatchlist } =
    useWatchlist(session?.address, token, requireSignIn);
  const refreshAlerts = useCallback(() => {
    if (!inFlight.current) setAlertsVersion(value => value + 1);
  }, []);

  useEffect(() => {
    if (!alertToken) return;
    let active = true;
    const generation = alertGeneration.current;
    setAlertsLoading(true);
    api.alerts(alertToken).then(result => {
      if (!active || generation !== alertGeneration.current) return;
      setAlerts(result.alerts);
      setAccountError('');
    }).catch(error => {
      if (!active || generation !== alertGeneration.current) return;
      setAccountError(errorMessage(error));
    }).finally(() => {
      if (active) setAlertsLoading(false);
    });
    return () => { active = false; };
  }, [alertToken, accountVersion, alertsVersion]);

  useEffect(() => {
    if (!alertToken) return;
    let active = true;
    deviceQueue.current = deviceQueue.current.then(async () => {
      if (!active) return;
      const previous = registeredDevice.current;
      if (deviceToken) {
        setDeviceStatus('Syncing this device…');
        await api.device(alertToken, deviceToken, 'PUT');
        if (previous !== deviceToken) track('notifications_registration', { result: 'success' });
      }
      if (previous && previous !== deviceToken) await api.device(alertToken, previous, 'DELETE');
      registeredDevice.current = deviceToken;
      if (active) setDeviceStatus(deviceToken ? 'Price alerts will be sent to this device.' : '');
    }).catch(() => {
      if (deviceToken) track('notifications_registration', { result: 'error' });
      if (active) setDeviceStatus('Could not sync notifications. Retry from Alerts.');
    });
    return () => { active = false; };
  }, [alertToken, deviceToken, accountVersion]);

  async function run(action: () => Promise<void>, label: string, onUnauthorized?: () => void) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(label);
    setActionError('');
    try {
      await action();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && onUnauthorized) onUnauthorized();
      else if (error instanceof ApiError && error.status === 401 && token) requireSignIn();
      else setActionError(errorMessage(error));
    } finally {
      inFlight.current = false;
      setPending('');
    }
  }

  async function signIn(walletSession: WalletSession) {
    try {
      const challenge = await api.challenge(walletSession.address);
      const signature = await signWalletMessage(walletSession, challenge.message);
      const verified = await api.verify(challenge.challenge, signature);
      if (verified.wallet !== walletSession.address || !verified.token) throw new Error('The server could not verify this wallet.');
      setToken(verified.token);
      track('wallet_sign_in_succeeded');
    } catch (error) {
      track('wallet_sign_in_failed');
      throw error;
    }
  }

  function connect() {
    if (!seekerReady || walletLoading) return;
    run(async () => {
      track('wallet_connect_started');
      const connected = await connectWallet().catch(error => {
        track('wallet_connect_failed');
        throw error;
      });
      track('wallet_connect_succeeded');
      setSession(connected);
      setSavedWalletAddress(connected.address);
      setWalletStorageError('');
      await AsyncStorage.setItem(savedWalletKey, connected.address).catch(() => {
        setWalletStorageError('Could not save this wallet address on this device.');
      });
      setPending('Approve the sign-in message in Seeker Wallet…');
      await signIn(connected);
    }, 'Connecting to Seeker Wallet…');
  }

  async function disconnect() {
    // Keep an explicit marker so a restart can't re-import the Seeker cache.
    await AsyncStorage.setItem(savedWalletKey, forgottenWallet).catch(() => {
      throw new Error('Could not disconnect the saved wallet. Try again.');
    });
    setToken(undefined);
    setSession(undefined);
    setSavedWalletAddress(undefined);
    setWalletStorageError('');
    await disconnectWallet().catch(() => {
      throw new Error('TabStocks cleared the saved wallet. Seeker could not clear its cached authorization.');
    });
    track(session ? 'wallet_disconnected' : 'wallet_forgotten');
  }

  function save(mint: string) {
    if (!watchlist) return;
    run(() => toggleWatchlist(mint), 'Saving watchlist…');
  }

  function openAlertComposer(stock?: Stock) {
    if (inFlight.current) return;
    setActionError('');
    setGuestAlertsRequested(true);
    setAlertComposer({ stock });
    track('alert_form_opened', { source: stock ? 'stock_detail' : 'alerts' });
  }

  function closeAlertComposer() {
    Keyboard.dismiss();
    setAlertComposer(undefined);
    setActionError('');
  }

  function createAlert(input: AlertInput) {
    if (!alertToken || !alerts) return;
    run(async () => {
      alertGeneration.current++;
      const created = await api.createAlert(alertToken, input);
      track('alert_created', { direction: input.direction });
      setAlerts(previous => [created, ...(previous ?? [])]);
      closeAlertComposer();
      AccessibilityInfo.announceForAccessibility('Price alert created');
    }, 'Creating alert…', recoverAlertSession);
  }

  function removeAlert(id: string) {
    if (!alertToken) return;
    run(async () => {
      alertGeneration.current++;
      await api.deleteAlert(alertToken, id);
      track('alert_deleted');
      setAlerts(previous => previous?.filter(item => item.id !== id));
    }, 'Removing alert…', recoverAlertSession);
  }

  function recoverAlertSession() {
    setActionError('Your alerts session expired. Try again.');
    retryGuestAlerts();
  }

  function retryAlertSync() {
    setAccountError('');
    retryGuestAlerts();
    setAccountVersion(value => value + 1);
  }

  const busy = Boolean(pending);
  const stocksTab = !inlineDetail && tab === 'Stocks';
  const watchlistTab = !inlineDetail && tab === 'Watchlist';
  const alertTab = !inlineDetail && tab === 'Alerts';
  const walletTab = isAndroid && !inlineDetail && tab === 'Wallet';
  const tabShowsQuotes = stocksTab || watchlistTab || inlineDetail || (walletTab && Boolean(portfolioAddress));
  const showsQuotes = tabShowsQuotes || Boolean(selectedMint);
  const cards = useMemo<MarketCard[]>(() => {
    const stocks = market?.stocks ?? [];
    if (stocksTab) return marketCards(stocks, query, filters);
    if (watchlistTab && watchlist) {
      const byMint = new Map(stocks.map(stock => [stock.mint, stock]));
      return watchlist.flatMap(mint => {
        const stock = byMint.get(mint);
        return stock ? [{ key: mint, ticker: stock.ticker, name: displayStockName(stock), quote: stock, listings: [stock] }] : [];
      });
    }
    return [];
  }, [filters, market, query, stocksTab, watchlist, watchlistTab]);
  const providerCard = providerChoice && cards.find(card => card.key === providerChoice.key);

  useEffect(() => {
    if (providerChoice && !providerCard) setProviderChoice(undefined);
  }, [providerChoice, providerCard]);

  useEffect(() => {
    if (!showsQuotes) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' && !inFlight.current) requestMarketRefresh();
    }, 45000);
    return () => clearInterval(timer);
  }, [requestMarketRefresh, showsQuotes]);

  useEffect(() => {
    if (!alertTab || selectedMint || !alertToken) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' && !inFlight.current) refreshAlerts();
    }, 30000);
    return () => clearInterval(timer);
  }, [alertTab, alertToken, refreshAlerts, selectedMint]);

  function selectTab(next: Tab) {
    if (!isAndroid && next === 'Wallet') return;
    setSelectedMint(undefined);
    setStockSheet(undefined);
    setProviderChoice(undefined);
    setAlertComposer(undefined);
    setTab(next);
    setActionError('');
    if (next === 'Stocks' && tab === next && !selectedMint) {
      scroll.current?.scrollToOffset({ offset: 0, animated: !reduceMotion });
    }
    if (next === 'Watchlist' && next !== tab && token) refreshWatchlist();
    if (next === 'Alerts' && next !== tab) {
      setGuestAlertsRequested(true);
      if (alertToken) refreshAlerts();
    }
  }

  function openTrade(stock: Stock, side: TradeSide) {
    if (!seekerReady || walletLoading || inFlight.current) return;
    setActionError('');
    setStockSheet({ stock, mode: side });
    track('swap_opened', { side });
    if (!session) connect();
    else if (!token) signInCurrentWallet();
  }

  function signInCurrentWallet() {
    if (session && seekerReady) run(() => signIn(session), 'Waiting for Seeker Wallet signature…');
  }

  function closeStockSheet() {
    if (tradeSide && inFlight.current) return false;
    setStockSheet(undefined);
    if (tradeSide) setActionError('');
  }

  const walletEntry = isAndroid && (
    <>
      {!session && seeker === 'unavailable' && (
        <Message>To connect a wallet, open TabStocks on a Solana Mobile Seeker with its wallet set up.</Message>
      )}
      {!session && seeker === 'checking' && <Message>Checking Seeker Connect…</Message>}
      {!session && seeker === 'error' && (
        <>
          <Message error>Could not check Seeker Wallet.</Message>
          <Action label="Retry Seeker Connect" onPress={() => {
            setSeeker('checking');
            setSeekerRetry(value => value + 1);
          }} />
        </>
      )}
      {/* Keep the SDK connection flow, but avoid mounting its ComposeView before Fabric attaches it. */}
      {!session && seekerReady && (
        <Action primary label="Connect with Seeker" disabled={busy || walletLoading} onPress={connect} />
      )}
      {session && !token && (
        <Action
          primary
          label="Sign in with Seeker"
          disabled={busy || !seekerReady}
          onPress={signInCurrentWallet}
        />
      )}
    </>
  );

  const status = !tradeSide && !alertComposer && (pending || actionError) ? (
    <View style={styles.status}>
      <Message error={Boolean(actionError)}>{actionError || pending}</Message>
    </View>
  ) : null;
  const marketErrorNotice = marketError ? (
    <View style={ui.section}>
      <Message error>{market ? 'Showing the last available prices. ' : ''}{marketError}</Message>
      <Action label="Retry market data" onPress={refreshMarketsManually} />
    </View>
  ) : null;
  const alertError = guestAlertError || accountError;
  const alertErrorNotice = alertError ? (
    <View style={ui.section}>
      <Message error>{alertError}</Message>
      <Action label="Retry alerts" onPress={retryAlertSync} />
    </View>
  ) : null;
  const savedToWatchlist = Boolean(selectedMint && watchlist?.includes(selectedMint));
  const hasActiveAlert = Boolean(alertToken && alerts?.some(alert => alert.mint === selectedMint && !alert.triggeredAt));
  const detailHeader = (
    <View style={styles.detailHeader}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Back to ' + tab}
        disabled={busy}
        onPress={closeAsset}
        style={styles.headerButton}
      >
        <View style={styles.chevron} />
      </Pressable>
      <View style={ui.fill}>
        <Text accessibilityRole="header" style={styles.ticker}>{selectedStock?.ticker ?? 'Stock'}</Text>
        {selectedStock && (
          <Text numberOfLines={1} style={ui.detail}>{selectedStock.name}{selectedStock.issuer ? ' · ' + selectedStock.issuer : ''}</Text>
        )}
      </View>
      {selectedStock && (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Set price alert"
            accessibilityHint={hasActiveAlert ? 'There is an active price alert for this stock' : undefined}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => openAlertComposer(selectedStock)}
            style={({ pressed }) => [styles.headerButton, pressed && styles.headerPressed]}
          >
            <AddAlertIcon color={hasActiveAlert ? colors.green : colors.muted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={savedToWatchlist ? 'Remove from watchlist' : 'Save to watchlist'}
            accessibilityState={{ selected: savedToWatchlist, disabled: busy || !watchlist }}
            disabled={busy || !watchlist}
            onPress={() => save(selectedStock.mint)}
            style={styles.headerButton}
          >
            <WatchlistIcon color={savedToWatchlist ? colors.green : colors.muted} size={24} filled={savedToWatchlist} />
          </Pressable>
        </>
      )}
    </View>
  );
  const detailBody = selectedStock && market ? (
    <View key={selectedMint} style={styles.sections}>
      <MarketChart stock={selectedStock} snapshot={market} version={marketVersion} />
    </View>
  ) : <Message>{market ? 'This asset is unavailable in the current catalog.' : 'Loading asset…'}</Message>;
  const alertReady = Boolean(alertToken && alerts) && !alertError;
  const alertPopup = alertComposer && (
    <AlertComposer
      stocks={market?.stocks ?? []} fixedStock={alertComposer.stock} pending={busy} ready={alertReady}
      notice={alertErrorNotice ?? (actionError ? <Message error>{actionError}</Message>
        : !alertReady ? <Message>Loading your alerts…</Message> : null)}
      onCreate={createAlert} onClose={closeAlertComposer}
    />
  );
  const tradeBar = seekerReady && selectedStock && (
    <TradeBar disabled={busy || walletLoading} onTrade={side => openTrade(selectedStock, side)} />
  );
  const sheetStock = stockSheet?.stock;
  const assetSheet = sheetStock && (
    <StockSheet
      title={tradeSide ? tradeLabels[tradeSide] + ' ' + sheetStock.ticker : sheetStock.ticker}
      subtitle={tradeSide ? 'Swap with Jupiter' : [displayStockName(sheetStock), sheetStock.issuer].filter(Boolean).join(' · ')}
      closeLabel={tradeSide ? 'Close trade' : 'Close quick actions'}
      quickStock={tradeSide ? undefined : sheetStock}
      tradeLayout={Boolean(tradeSide && session && token)}
      disabled={Boolean(tradeSide && busy)}
      onClose={closeStockSheet}
    >
      {dismiss => tradeSide ? (
        <>
          {(actionError || pending) && (
            <View style={ui.content}><Message error={Boolean(actionError)}>{actionError || pending}</Message></View>
          )}
          {session && token ? (
            <Trade key={session.address + sheetStock.mint + tradeSide}
              stock={sheetStock} side={tradeSide} session={session} token={token} pending={busy} run={run}
              onEdit={() => setActionError('')} onSessionExpired={requireSignIn} />
          ) : !busy && <View style={ui.section}>{walletEntry}</View>}
        </>
      ) : (
        <StockQuickActions
          saved={Boolean(watchlist?.includes(sheetStock.mint))}
          busy={busy}
          watchlistReady={Boolean(watchlist)}
          onSave={() => {
            dismiss();
            save(sheetStock.mint);
          }}
          onBuy={seekerReady && !walletLoading ? () => openTrade(sheetStock, 'buy') : undefined}
        />
      )}
    </StockSheet>
  );

  const tabScreen = (
    <SafeAreaView style={ui.screen}>
      {(!nativeStack || !selectedMint) && status}
      {inlineDetail && detailHeader}
      <FlatList
        ref={scroll}
        data={cards}
        numColumns={2}
        initialNumToRender={12}
        keyExtractor={card => card.key}
        contentContainerStyle={ui.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={tabShowsQuotes || (alertTab && Boolean(alertToken))
          ? <RefreshControl refreshing={alertTab ? alertsLoading : marketRefreshing && Boolean(market)} onRefresh={() => {
            if (watchlistTab) refreshWatchlist();
            if (alertTab) refreshAlerts();
            else refreshMarketsManually();
          }} tintColor={colors.green} colors={[colors.green]} />
          : undefined}
        renderItem={({ item, index }) => (
          <View style={[styles.tile, index % 2 === 0 ? styles.leftTile : styles.rightTile]}>
            <StockCard
              stock={item.quote}
              group={item.listings.length > 1 ? item : undefined}
              onOpen={openMarketCard}
              onQuickActions={stocksTab && !selectedMint ? openMarketActions : undefined}
            />
          </View>
        )}
        ListHeaderComponent={
          <View style={styles.sections}>
            {stocksTab ? (
              <BoardHeader
                query={query}
                filters={filters}
                source={cards.length > 0 ? market?.source : undefined}
                onSearch={setQuery}
                onFilters={next => {
                  setFilters(next);
                  track('stock_filter_applied', { category: next.category, provider: next.provider ?? 'all' });
                }}
              />
            ) : !inlineDetail && !alertTab && (
              <View style={ui.between}>
                <Text accessibilityRole="header" style={ui.title}>{tab}</Text>
                {watchlistTab && cards.length > 0 && <Action label="Add stocks" onPress={() => selectTab('Stocks')} />}
              </View>
            )}

            {tabShowsQuotes && marketErrorNotice}
            {stocksTab && market && cards.length === 0 && (
              <View style={ui.section}>
                <Message>No stocks match your search and filters.</Message>
                <Action label="Reset filters" onPress={() => { setQuery(''); setFilters(defaultMarketFilters); }} />
              </View>
            )}
            {inlineDetail && detailBody}

            {watchlistTab && (
              <>
                {watchlistError ? (
                  <View style={ui.section}>
                    <Message error>{watchlistError}</Message>
                    <Action label="Retry watchlist" onPress={() => { refreshWatchlist(); }} />
                  </View>
                ) : !watchlist && <Message>Loading your watchlist…</Message>}
                {watchlist && !watchlist.length && (
                  <View style={ui.section}>
                    <Text accessibilityRole="header" style={ui.heading}>No favorites yet</Text>
                  <Message>Press and hold a card in Stocks to add it to your watchlist.</Message>
                    <Action primary label="Browse stocks" onPress={() => selectTab('Stocks')} />
                  </View>
                )}
                {Boolean(watchlist?.length) && cards.length === 0 && !marketError && (
                  <Message>{market ? 'Your saved instruments are unavailable in this catalog.' : 'Loading prices…'}</Message>
                )}
              </>
            )}

            {alertTab && (
              <AlertList
                alerts={alertToken ? alerts : undefined} stocks={market?.stocks ?? []}
                notice={alertErrorNotice ?? ((!alertToken || !alerts) && <Message>Loading your alerts…</Message>)}
                pending={busy} onOpen={openAsset} onDelete={removeAlert} onCreate={() => openAlertComposer()}
              />
            )}

            {walletTab && (
              <WalletScreen
                owner={portfolioAddress} stocks={market?.stocks} busy={busy || walletLoading}
                account={walletLoading && !portfolioAddress ? <Message>Loading saved wallet…</Message> : (
                  <>
                    {walletStorageError && <Message error>{walletStorageError}</Message>}
                    {!portfolioAddress && walletEntry}
                  </>
                )}
                onOpenStock={openAsset} onBrowseStocks={() => selectTab('Stocks')}
                onDisconnect={() => run(disconnect, 'Disconnecting…')}
              />
            )}

            <Notifications visible={alertTab} onToken={setDeviceToken} onOpenAsset={openAsset} onAlertReceived={refreshAlerts} />
            {alertTab && alertToken && deviceStatus ? <Message>{deviceStatus}</Message> : null}
            {alertTab && alertToken && deviceStatus.startsWith('Could not') && (
              <Action label="Retry notifications sync" onPress={retryAlertSync} />
            )}
            {alertTab && <AnalyticsSetting {...analytics} />}
          </View>
        }
        ListEmptyComponent={stocksTab && !market && !marketError ? <StocksLoading /> : undefined}
        ListFooterComponent={market && watchlistTab && cards.length > 0 ? (
          <View style={styles.attribution}><Attribution source={market.source} /></View>
        ) : undefined}
      />
      {inlineDetail ? tradeBar : <BottomTabs active={tab} busy={busy} showWallet={isAndroid} onSelect={selectTab} />}
      {(!selectedMint || inlineDetail) && alertPopup}
      {(!selectedMint || inlineDetail) && assetSheet}
      {providerCard && providerChoice && !selectedMint && (
        <ProviderPicker
          key={providerCard.key}
          card={providerCard}
          source={market?.source}
          quickActions={providerChoice.mode === 'actions'}
          onClose={() => setProviderChoice(undefined)}
          onSelect={stock => providerChoice.mode === 'actions' ? openQuickActions(stock) : openAsset(stock.mint)}
        />
      )}
    </SafeAreaView>
  );

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      {nativeStack ? (
        <ScreenStack style={ui.screen}>
          <ScreenStackItem key="tabs" screenId="tabs" headerConfig={hiddenHeader} contentStyle={ui.screen}>
            {tabScreen}
          </ScreenStackItem>
          {selectedMint && (
            <ScreenStackItem
              key={selectedMint}
              screenId={selectedMint}
              headerConfig={hiddenHeader}
              contentStyle={ui.screen}
              fullScreenSwipeEnabled={false}
              gestureEnabled={!busy && !stockSheet && !alertComposer}
              preventNativeDismiss={busy || Boolean(stockSheet || alertComposer)}
              onDismissed={() => setSelectedMint(current => current === selectedMint ? undefined : current)}
            >
              <SafeAreaView style={ui.screen}>
                {status}
                {detailHeader}
                <ScrollView
                  contentContainerStyle={ui.content}
                  keyboardShouldPersistTaps="handled"
                  refreshControl={
                    <RefreshControl
                      refreshing={marketRefreshing && Boolean(market)}
                      onRefresh={refreshMarketsManually}
                      tintColor={colors.green}
                      colors={[colors.green]}
                    />
                  }
                >
                  <View style={styles.sections}>
                    {marketErrorNotice}
                    {detailBody}
                  </View>
                </ScrollView>
                {alertPopup}
              </SafeAreaView>
            </ScreenStackItem>
          )}
        </ScreenStack>
      ) : tabScreen}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  sections: { gap: 12, marginBottom: 8 },
  detailHeader: { ...ui.row, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 4 },
  headerButton: { height: 44, width: 44, borderRadius: 13, backgroundColor: colors.panel, justifyContent: 'center', alignItems: 'center' },
  headerPressed: { opacity: 0.72 },
  chevron: { width: 10, height: 10, marginLeft: 4, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: colors.text, transform: [{ rotate: '45deg' }] },
  ticker: { color: colors.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  status: { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.panel },
  tile: { width: '50%', marginBottom: 8 },
  leftTile: { paddingRight: 4 },
  rightTile: { paddingLeft: 4 },
  attribution: { paddingVertical: 4 },
});
