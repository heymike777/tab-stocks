import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { AppState, Platform, RefreshControl, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native';
import { AlertForm, AlertList } from './AlertForm';
import { api, ApiError, type AlertInput, type MarketSnapshot, type PriceAlert } from './api';
import { revokeNotificationRegistration } from './firebaseRuntime';
import { Action, colors, errorMessage, Message, ui } from './interface';
import { MarketChart, StockList } from './Markets';
import { Notifications } from './Notifications';
import { Trade } from './Trade';
import { connectWallet, disconnectWallet, seekerAvailable, signWalletMessage, type WalletSession } from './wallet';

const tabs = ['Markets', 'Watchlist', 'Alerts'] as const;
type Tab = typeof tabs[number];

export default function App() {
  const [tab, setTab] = useState<Tab>('Markets');
  const [selectedMint, setSelectedMint] = useState<string>();
  const [market, setMarket] = useState<MarketSnapshot>();
  const [marketError, setMarketError] = useState('');
  const [marketLoading, setMarketLoading] = useState(true);
  const [marketVersion, setMarketVersion] = useState(0);

  const [session, setSession] = useState<WalletSession>();
  const [token, setToken] = useState<string>();
  const [showSeeker, setShowSeeker] = useState(false);
  const [pending, setPending] = useState('');
  const [actionError, setActionError] = useState('');
  const inFlight = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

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
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [selectedMint, tab]);

  const refreshMarkets = useCallback(() => {
    setMarketLoading(true);
    setMarketError('');
    setMarketVersion(value => value + 1);
  }, []);

  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') refreshMarkets();
    });
    let mounted = true;
    seekerAvailable().then(available => { if (mounted) setShowSeeker(available); }).catch(() => undefined);
    return () => { mounted = false; listener.remove(); };
  }, [refreshMarkets]);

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
    const signed = await signWalletMessage(walletSession, challenge.message);
    setSession(signed.session);
    const verified = await api.verify(challenge.challenge, signed.signature);
    if (verified.wallet !== walletSession.address || !verified.token) throw new Error('The server could not verify this wallet.');
    setAccountError('');
    setToken(verified.token);
  }

  function connect(kind: WalletSession['kind']) {
    run(async () => {
      const connected = await connectWallet(kind);
      setSession(connected);
      setPending('Approve the sign-in message in your wallet…');
      await signIn(connected);
    }, 'Connecting wallet…');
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
      await disconnectWallet(session);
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
  const alertTab = !selectedMint && tab === 'Alerts';

  return (
    <SafeAreaProvider>
      <SafeAreaView style={ui.screen}>
        <StatusBar barStyle="light-content" />
        {pending || actionError ? (
          <View style={styles.status}>
            <Message error={Boolean(actionError)}>{actionError || pending}</Message>
          </View>
        ) : null}
        <ScrollView
          ref={scroll}
          contentContainerStyle={ui.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={marketLoading && Boolean(market)} onRefresh={refreshMarkets} tintColor={colors.green} colors={[colors.green]} />}
        >
          <View style={ui.between}>
            <Text accessibilityRole="header" style={ui.title}>TabStocks</Text>
            {session && <Action label="Disconnect" disabled={busy} onPress={() => run(disconnect, 'Disconnecting…')} />}
          </View>
          {Platform.OS === 'android' && !session && (
            showSeeker ? (
              <View style={ui.row}>
                <SeekerConnectButton theme="dark" style={styles.seeker} enabled={!busy} onPress={() => connect('seeker')} />
                <Action label="Connect wallet" disabled={busy} onPress={() => connect('mwa')} />
              </View>
            ) : <Action label="Connect wallet" primary disabled={busy} onPress={() => connect('mwa')} />
          )}
          {session && !token && (
            <Action label="Sign in with wallet" primary disabled={busy} onPress={() => run(() => signIn(session), 'Waiting for wallet signature…')} />
          )}
          {session && token && <Text style={ui.detail}>Wallet {session.address.slice(0, 6)}…{session.address.slice(-4)}</Text>}
          {marketError ? (
            <View style={ui.section}>
              <Message error>{market ? 'Showing the last available prices. ' : ''}{marketError}</Message>
              <Action label="Retry market data" onPress={refreshMarkets} />
            </View>
          ) : !market && <Message>Loading markets…</Message>}
          {market?.stale && !marketError && <Message>Showing cached prices.</Message>}
          {token && accountError ? (
            <View style={ui.section}>
              <Message error>{accountError}</Message>
              <Action label="Retry wallet data" onPress={retryAccount} />
            </View>
          ) : null}
          <View style={ui.wrap}>
            {tabs.map(item => (
              <Action key={item} label={item} selected={tab === item && !selectedMint} disabled={busy} onPress={() => {
                setSelectedMint(undefined);
                setTab(item);
                setActionError('');
              }} />
            ))}
          </View>
          {selectedMint ? (
            <>
              <Action label={'Back to ' + tab.toLowerCase()} disabled={busy} onPress={() => setSelectedMint(undefined)} />
              {selectedStock && market ? (
                <View key={selectedMint} style={styles.asset}>
                  <Text accessibilityRole="header" style={ui.heading}>{selectedStock.ticker} · {selectedStock.name}</Text>
                  <MarketChart stock={selectedStock} snapshot={market} version={marketVersion} />
                  {token && session ? (
                    <>
                      <Action
                        label={watchlist?.includes(selectedStock.mint) ? 'Remove from watchlist' : 'Save to watchlist'}
                        disabled={busy || !watchlist}
                        onPress={() => save(selectedStock.mint)}
                      />
                      {alerts && <AlertForm mint={selectedStock.mint} pending={busy} onCreate={createAlert} />}
                      <Trade stock={selectedStock} session={session} token={token} pending={busy} run={run} onSession={setSession} />
                    </>
                  ) : <Message>Connect and sign in to save this stock, set an alert, or swap.</Message>}
                </View>
              ) : <Message>{market ? 'This asset is unavailable in the current catalog.' : 'Loading the alert’s asset…'}</Message>}
            </>
          ) : tab === 'Markets' ? (
            market && <StockList snapshot={market} searchEnabled onOpen={openAsset} />
          ) : tab === 'Watchlist' ? (
            token ? market && watchlist && <StockList snapshot={market} saved={watchlist} onOpen={openAsset} /> :
              <Message>Connect and sign in to view your watchlist.</Message>
          ) : token && alerts ? (
            <AlertList alerts={alerts} stocks={market?.stocks ?? []} pending={busy} onOpen={openAsset} onDelete={removeAlert} />
          ) : <Message>{token ? 'Loading your alerts…' : 'Connect and sign in to manage price alerts.'}</Message>}
          <Notifications visible={alertTab} onToken={setDeviceToken} onOpenAsset={openAsset} />
          {alertTab && token && deviceStatus ? <Message>{deviceStatus}</Message> : null}
          {alertTab && token && deviceStatus.startsWith('Could not') && (
            <Action label="Retry notifications sync" onPress={retryAccount} />
          )}
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  asset: { gap: 12 },
  seeker: { height: 48, flex: 1 },
  status: { paddingHorizontal: 20, paddingVertical: 8, backgroundColor: colors.panel },
});
