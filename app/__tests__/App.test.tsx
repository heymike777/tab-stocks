import React from 'react';
import type { Signature } from '@solana/kit';
import ReactTestRenderer, { type ReactTestInstance } from 'react-test-renderer';
import { AccessibilityInfo, Animated, AppState, Clipboard, FlatList, Image, Linking, Modal, Platform, Text, TextInput } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import App from '../App';
import { api, solMint, type MarketSnapshot, type PriceAlert, type Stock } from '../api';
import { BottomTabs } from '../BottomTabs';
import { Action } from '../interface';
import { BoardHeader, defaultMarketFilters, marketCards, type MarketCard } from '../MarketBoard';
import { MarketChart } from '../Markets';
import { Notifications } from '../Notifications';
import { StocksLoading } from '../StocksLoading';
import { useGuestAlerts } from '../useGuestAlerts';
import { connectWallet, disconnectWallet, restoreWalletAddress, seekerAvailable, sendWalletSwap, signWalletMessage, type WalletSession } from '../wallet';
import { WalletScreen } from '../WalletScreen';

const mockSignatureStatus = jest.fn();

jest.mock('../Notifications', () => ({ Notifications: () => null }));
jest.mock('../analytics', () => ({
  track: jest.fn(),
  trackScreen: jest.fn(),
  useAnalyticsPreference: () => ({ preference: 'unavailable', choose: jest.fn(), saving: false, failed: false }),
}));
jest.mock('../useGuestAlerts', () => ({ useGuestAlerts: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@solana/kit', () => ({
  address: (value: string) => value,
  isAddress: (value: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value),
  createSolanaRpc: () => ({
    getSignatureStatuses: (...args: unknown[]) => ({ send: () => mockSignatureStatus(...args) }),
    getBalance: () => ({ send: async () => ({ value: 2500000000n }) }),
    getTokenAccountsByOwner: (_owner: string, { programId }: { programId: string }) => ({
      send: async () => ({
        value: (programId.startsWith('Tokenz')
          ? [{ mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', uiAmountString: '2', amount: '200000000', decimals: 8 }]
          : [{ mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', uiAmountString: '50', amount: '50000000', decimals: 6 }]
        ).map(item => ({ account: { data: { parsed: { info: { mint: item.mint, tokenAmount: item } } } } })),
      }),
    }),
  }),
}));
jest.mock('../wallet', () => ({
  seekerAvailable: jest.fn(),
  restoreWalletAddress: jest.fn(),
  connectWallet: jest.fn(),
  disconnectWallet: jest.fn(),
  signWalletMessage: jest.fn(),
  sendWalletSwap: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaProvider: View,
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

jest.mock('react-native-screens', () => {
  const { View } = jest.requireActual('react-native');
  return { ScreenStack: View, ScreenStackItem: View };
});

const mint = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh';
const wallet = '11111111111111111111111111111111';
const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const base = 'https://api.tabstocks.app';
const session = { address: wallet } as WalletSession;
const challenge = { challenge: 'challenge-id', message: 'exact server-issued text' };

beforeEach(async () => {
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  jest.mocked(useGuestAlerts).mockReturnValue({ retry: jest.fn() });
  jest.mocked(restoreWalletAddress).mockReset().mockResolvedValue(undefined);
  await AsyncStorage.clear();
});

function action(root: ReactTestInstance, label: string) {
  const candidate = root.findAllByType(Action).find(node => node.props.label === label);
  if (!candidate) throw new Error('Missing button: ' + label);
  return candidate.props.onPress as () => void;
}

function tab(root: ReactTestInstance, label: string) {
  const control = root.findAll(node => node.props.accessibilityLabel === label &&
    node.props.accessibilityRole === 'tab' && typeof node.props.onPress === 'function')[0];
  if (!control) throw new Error('Missing bottom tab: ' + label);
  return control;
}

function press(root: ReactTestInstance, label: string) {
  const control = root.findAll(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];
  if (!control) throw new Error('Missing control: ' + label);
  return control.props.onPress as () => void;
}

function swapAmount(root: ReactTestInstance, symbol: string) {
  return root.findAllByType(Text).find(node => node.props.accessibilityLabel === 'Amount in ' + symbol)?.props.accessibilityValue.text;
}

async function closePopup(root: ReactTestInstance, onClose: () => void, remaining = 0) {
  jest.useFakeTimers();
  try {
    await ReactTestRenderer.act(async () => {
      onClose();
      jest.advanceTimersByTime(250);
    });
    expect(root.findAllByType(Modal)).toHaveLength(remaining);
  } finally {
    jest.useRealTimers();
  }
}

test.each([
  [false, false], [true, false], [false, true], [true, true],
])('updates the active tab with Reduce Motion %s and Wallet visible %s', async (reduceMotion, showWallet) => {
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(reduceMotion);
  const slide = jest.spyOn(Animated, 'timing');
  const pulse = jest.spyOn(Animated, 'spring');
  const onSelect = jest.fn();
  const lastTab = showWallet ? 'Wallet' : 'Alerts';
  let bar: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => {
      bar = ReactTestRenderer.create(<BottomTabs active="Stocks" busy={false} showWallet={showWallet} onSelect={onSelect} />);
    });
    const root = bar!.root;
    const row = root.findAll(node => node.props.accessibilityRole === 'tablist' && typeof node.props.onLayout === 'function')[0];
    await ReactTestRenderer.act(async () => { row.props.onLayout({ nativeEvent: { layout: { width: 360 } } }); });
    expect(slide).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => { tab(root, 'Watchlist').props.onPress(); });
    expect(onSelect).toHaveBeenLastCalledWith('Watchlist');
    await ReactTestRenderer.act(async () => {
      bar!.update(<BottomTabs active="Watchlist" busy={false} showWallet={showWallet} onSelect={onSelect} />);
    });
    await ReactTestRenderer.act(async () => {
      bar!.update(<BottomTabs active={lastTab} busy={false} showWallet={showWallet} onSelect={onSelect} />);
    });
    expect(tab(root, 'Stocks').props.accessibilityState.selected).toBe(false);
    expect(tab(root, 'Watchlist').props.accessibilityState.selected).toBe(false);
    expect(tab(root, lastTab).props.accessibilityState.selected).toBe(true);
    expect(root.findAll(node => node.props.accessibilityLabel === 'Wallet').length > 0).toBe(showWallet);

    if (reduceMotion) {
      expect(slide).not.toHaveBeenCalled();
      expect(pulse).not.toHaveBeenCalled();
    } else {
      expect(slide).toHaveBeenCalledTimes(2);
      const step = 364 / (showWallet ? 4 : 3);
      expect(slide).toHaveBeenNthCalledWith(1, expect.any(Animated.Value), expect.objectContaining({ toValue: step, useNativeDriver: true }));
      expect(slide).toHaveBeenNthCalledWith(2, expect.any(Animated.Value), expect.objectContaining({
        toValue: step * (showWallet ? 3 : 2), useNativeDriver: true,
      }));
      expect(pulse).toHaveBeenCalledTimes(2);
    }
  } finally {
    await ReactTestRenderer.act(async () => { bar?.unmount(); });
    slide.mockRestore();
    pulse.mockRestore();
  }
});

test.each([false, true])('scrolls to the top when Stocks is tapped again with Reduce Motion set to %s', async reduceMotion => {
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(reduceMotion);
  const savedFetch = global.fetch;
  global.fetch = jest.fn().mockResolvedValue({
    ok: true, status: 200, json: async () => ({ stocks: [], source: 'CoinGecko' }),
  });
  const scrollToOffset = jest.spyOn(FlatList.prototype, 'scrollToOffset');
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    const board = root.findByType(BoardHeader);
    await ReactTestRenderer.act(async () => { board.props.onSearch('NVIDIA'); });
    scrollToOffset.mockClear();

    await ReactTestRenderer.act(async () => { tab(root, 'Stocks').props.onPress(); });

    expect(scrollToOffset).toHaveBeenCalledTimes(1);
    expect(scrollToOffset).toHaveBeenCalledWith({ offset: 0, animated: !reduceMotion });
    expect(board.props.query).toBe('NVIDIA');
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    scrollToOffset.mockRestore();
    global.fetch = savedFetch;
  }
});

test('refreshes Stocks silently on resume and shows the indicator for a manual pull', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'ios');
  const appState = jest.mocked(AppState.addEventListener).mockClear();
  const scrollToOffset = jest.spyOn(FlatList.prototype, 'scrollToOffset');
  const snapshot: MarketSnapshot = {
    source: 'CoinGecko', fetchedAt: '2026-12-06T10:30:00Z', stale: false,
    stocks: [{ mint, ticker: 'NVDAx', name: 'NVIDIA xStock', assetType: 'stock', issuer: 'xStocks',
      priceUsd: 120, change24h: 1.2, volume24hUsd: 25 }],
  };
  const updated = { ...snapshot, source: 'CoinGecko / GeckoTerminal', stocks: [{ ...snapshot.stocks[0], priceUsd: 123 }] };
  let finishRefresh: (value: MarketSnapshot) => void;
  const pendingSnapshot = () => new Promise<MarketSnapshot>(resolve => { finishRefresh = resolve; });
  const markets = jest.spyOn(api, 'markets')
    .mockResolvedValueOnce(snapshot)
    .mockImplementationOnce(pendingSnapshot)
    .mockRejectedValueOnce(new Error('Offline'))
    .mockImplementationOnce(pendingSnapshot);
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;

  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    const list = root.findByType(FlatList);
    const control = () => list.props.refreshControl.props;
    const sourceCredit = () => root.findByType(BoardHeader).findAllByType(Text)
      .find(node => node.props.accessibilityRole === 'link')?.props.children;
    const [, changeState] = appState.mock.calls.find(([event]) => event === 'change')!;
    const resume = () => {
      changeState('background');
      changeState('active');
    };
    scrollToOffset.mockClear();

    await ReactTestRenderer.act(async () => { resume(); });
    expect(markets).toHaveBeenCalledTimes(2);
    expect(control().refreshing).toBe(false);
    expect(list.props.data.map((card: MarketCard) => card.quote)).toEqual(snapshot.stocks);
    expect(sourceCredit()).toBe('Market data by CoinGecko');
    await ReactTestRenderer.act(async () => { finishRefresh(updated); });
    expect(list.props.data.map((card: MarketCard) => card.quote)).toEqual(updated.stocks);
    expect(sourceCredit()).toBe('Market data by GeckoTerminal (CoinGecko)');

    await ReactTestRenderer.act(async () => { resume(); });
    expect(markets).toHaveBeenCalledTimes(3);
    expect(root.findAllByType(Action).some(node => node.props.label === 'Retry market data')).toBe(false);
    expect(list.props.data.map((card: MarketCard) => card.quote)).toEqual(updated.stocks);

    await ReactTestRenderer.act(async () => { resume(); });
    expect(control().refreshing).toBe(false);
    await ReactTestRenderer.act(async () => { control().onRefresh(); });
    expect(control().refreshing).toBe(true);
    expect(markets).toHaveBeenCalledTimes(4);
    await ReactTestRenderer.act(async () => { finishRefresh(updated); });
    expect(control().refreshing).toBe(false);
    expect(root.findByType(FlatList)).toBe(list);
    expect(scrollToOffset).not.toHaveBeenCalled();
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    markets.mockRestore();
    scrollToOffset.mockRestore();
    platform.restore();
  }
});

test.each([
  ['ios', true], ['android', true], ['android', false],
] as const)('manages favorites and gates trading on %s with Seeker availability %s', async (os, available) => {
  const platform = jest.replaceProperty(Platform, 'OS', os);
  const checkSeeker = jest.mocked(seekerAvailable).mockClear().mockResolvedValue(available);
  const canTrade = os === 'android' && available;
  const savedFetch = global.fetch;
  const calls = jest.fn().mockResolvedValue({
    ok: true, status: 200, json: async () => ({
      source: 'CoinGecko',
      stocks: [{ mint, ticker: 'NVDAx', name: 'NVIDIA xStock', issuer: 'xStocks', priceUsd: 120, change24h: 1.2, volume24hUsd: 25 }],
      candles: [[1730000000, 119, 121, 118, 120, 25]],
    }),
  });
  global.fetch = calls;
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    const list = root.findByType(FlatList);
    const card = () => root.findAll(node => node.props.accessibilityLabel === 'NVDAx, NVIDIA' && typeof node.props.onLongPress === 'function')[0];
    expect(root.findAll(node => node.props.accessibilityRole === 'tab' && node.props.accessibilityLabel === 'Wallet').length > 0)
      .toBe(os === 'android');
    if (os === 'ios') {
      expect(checkSeeker).not.toHaveBeenCalled();
      await ReactTestRenderer.act(async () => { tab(root, 'Alerts').props.onPress(); });
      expect(root.findAllByType(Action).some(node => node.props.label === 'Open Wallet')).toBe(false);
      await ReactTestRenderer.act(async () => { tab(root, 'Stocks').props.onPress(); });
    }

    await ReactTestRenderer.act(async () => { card().props.onLongPress(); });
    await closePopup(root, press(root, 'Add to Watchlist'));
    await ReactTestRenderer.act(async () => { tab(root, 'Watchlist').props.onPress(); });
    expect(press(root, 'NVDAx, NVIDIA')).toBeDefined();
    expect(card()).toBeUndefined();
    await ReactTestRenderer.act(async () => { tab(root, 'Stocks').props.onPress(); });

    await ReactTestRenderer.act(async () => {
      card().props.onAccessibilityAction({ nativeEvent: { actionName: 'quickActions' } });
    });
    expect(press(root, 'Remove from Watchlist')).toBeDefined();
    if (canTrade) {
      jest.mocked(connectWallet).mockClear().mockRejectedValueOnce(new Error('Connection cancelled'));
      const modal = root.findByType(Modal);
      await ReactTestRenderer.act(async () => { press(root, 'Quick Buy')(); });
      expect(root.findByType(Modal)).toBe(modal);
      expect(root.findAllByType(Text).some(node => node.props.children === 'Buy NVDAx')).toBe(true);
      expect(connectWallet).toHaveBeenCalledTimes(1);
      expect(action(root, 'Connect with Seeker')).toBeDefined();
      await closePopup(root, press(root, 'Close trade'));
    } else {
      expect(root.findAll(node => node.props.accessibilityLabel === 'Quick Buy')).toHaveLength(0);
      expect(root.findAllByType(Action).some(node => node.props.label === 'Connect with Seeker')).toBe(false);
      await closePopup(root, press(root, 'Close quick actions'));
    }
    expect(root.findAllByType(MarketChart)).toHaveLength(0);
    expect(calls.mock.calls.every(([url]) => url === base + '/v1/stocks')).toBe(true);
    expect(root.findByType(FlatList)).toBe(list);
    expect(tab(root, 'Stocks').props.accessibilityState.selected).toBe(true);
    await ReactTestRenderer.act(async () => { card().props.onLongPress(); });
    await closePopup(root, press(root, 'Remove from Watchlist'));
    await ReactTestRenderer.act(async () => { tab(root, 'Watchlist').props.onPress(); });
    expect(action(root, 'Browse stocks')).toBeDefined();
    await ReactTestRenderer.act(async () => { tab(root, 'Stocks').props.onPress(); });
    await ReactTestRenderer.act(async () => { press(root, 'NVDAx, NVIDIA')(); });
    expect(root.findAllByType(MarketChart)).toHaveLength(1);
    for (const label of ['Buy', 'Sell']) {
      expect(root.findAll(node => node.props.accessibilityLabel === label).length > 0).toBe(canTrade);
    }
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    global.fetch = savedFetch;
    platform.restore();
  }
});

test('syncs a guest favorite, shows wallet holdings, creates an alert and swaps only with the current quote', async () => {
  jest.mocked(useGuestAlerts).mockImplementation(requested => ({ token: requested ? 'firebase-guest-id-token' : undefined, retry: jest.fn() }));
  jest.mocked(seekerAvailable).mockResolvedValue(true);
  jest.mocked(connectWallet).mockClear().mockResolvedValue(session);
  jest.mocked(signWalletMessage).mockResolvedValue('detached-signature');
  const submitted = '2'.repeat(88) as Signature;
  jest.mocked(sendWalletSwap).mockReset().mockResolvedValue(submitted);
  mockSignatureStatus.mockReset().mockResolvedValue({ value: [null] });
  const calls = jest.fn(async (_url: string, _options: RequestInit) => ({ ok: true, status: 200, json: async () => ({}) }));
  let releaseOldQuote: (() => void) | undefined;
  let saved: string[] = [];
  let priceAlerts = [{ id: 'existing-alert', mint, direction: 'below', threshold: 100, triggeredAt: 1730000000000 }];
  calls.mockImplementation(async (url, options) => {
    const path = url.slice(base.length);
    let response: object;
    if (path === '/v1/stocks') {
      response = { source: 'CoinGecko', stale: false, stocks: [
        { mint, ticker: 'NVDAx', name: 'NVIDIA xStock', priceUsd: 120, change24h: 1.2, volume24hUsd: 25,
          assetType: 'stock', trend7d: [114, 116, 113, 120] },
      ] };
    } else if (path === '/v1/auth/challenge') {
      response = challenge;
    } else if (path === '/v1/auth/verify') {
      response = { token: 'api-session', wallet };
    } else if (path === '/v1/watchlist') {
      if (options.method === 'PATCH') {
        const { add, remove } = JSON.parse(String(options.body)) as { add: string[]; remove: string[] };
        saved = [...new Set([...saved, ...add])].filter(item => !remove.includes(item));
      }
      response = { mints: saved };
    } else if (path === '/v1/alerts') {
      if (options.method === 'POST') {
        const alert = { ...JSON.parse(String(options.body)), id: 'new-alert' };
        priceAlerts = [alert, ...priceAlerts];
        response = alert;
      } else {
        response = { alerts: priceAlerts };
      }
    } else if (['1h', '4h'].some(interval => path === '/v1/stocks/' + mint + '/chart?interval=' + interval)) {
      response = { source: 'CoinGecko', candles: [[1730000000, 119, 121, 118, 120, 25]] };
    } else if (path === '/v1/stocks/' + mint) {
      response = { mint, decimals: 8 };
    } else if (path === '/v1/swap/build') {
      const { inputMint, outputMint, amount } = JSON.parse(String(options.body));
      if (amount === '10600000') {
        await new Promise<void>(resolve => { releaseOldQuote = resolve; });
      }
      const feeMint = inputMint === mint ? outputMint : inputMint;
      response = {
        transaction: 'unsigned-transaction', inputMint,
        outputMint, taker: wallet, inAmount: amount, outAmount: amount === '10600000' ? '19000000' : '10000000',
        otherAmountThreshold: '9900000', swapMode: 'ExactIn',
        networkFeeLamports: '5000', minContextSlot: 12345, expiresInMs: 45000,
        platformFee: { basisPoints: 100, mint: feeMint, amount: inputMint === mint ? '101010' : (BigInt(amount) / 100n).toString() },
      };
    } else {
      throw new Error('Unexpected request: ' + path);
    }
    return { ok: true, status: 200, json: async () => response };
  });
  const savedFetch = global.fetch;
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  global.fetch = calls as unknown as typeof fetch;
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    expect(tab(root, 'Stocks').props.accessibilityState.selected).toBe(true);
    expect(root.findByType(FlatList).props.numColumns).toBe(2);
    expect(root.findAll(node => node.props.testID === 'stock-sparkline').length).toBeGreaterThan(0);
    expect(calls.mock.calls.map(([url]) => url)).toEqual([base + '/v1/stocks']);
    await ReactTestRenderer.act(async () => { press(root, 'NVDAx, NVIDIA')(); });
    await ReactTestRenderer.act(async () => { press(root, 'Save to watchlist')(); });
    await ReactTestRenderer.act(async () => { press(root, 'Back to Stocks')(); });
    await ReactTestRenderer.act(async () => { tab(root, 'Wallet').props.onPress(); });
    expect(connectWallet).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => { action(root, 'Connect with Seeker')(); });
    expect(connectWallet).toHaveBeenCalledWith();
    expect(signWalletMessage).toHaveBeenCalledWith(session, challenge.message);
    expect(calls).toHaveBeenCalledWith(base + '/v1/auth/verify', expect.objectContaining({
      body: JSON.stringify({ challenge: challenge.challenge, signature: 'detached-signature' }),
    }));
    expect(calls).toHaveBeenCalledWith(base + '/v1/watchlist', expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ add: [mint], remove: [] }),
      headers: expect.objectContaining({ Authorization: 'Bearer api-session' }),
    }));
    expect(root.findAllByType(Text).map(node => node.props.children)).toEqual(expect.arrayContaining([
      'Stock portfolio', '$240.00', 'Balances', '2.5', '50', 'Positions', '111111…111111',
    ]));
    const copy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => {});
    try {
      await ReactTestRenderer.act(async () => { press(root, 'Copy wallet address')(); });
      expect(copy).toHaveBeenCalledWith(wallet);
    } finally {
      copy.mockRestore();
    }
    await ReactTestRenderer.act(async () => { tab(root, 'Watchlist').props.onPress(); });
    expect(press(root, 'NVDAx, NVIDIA')).toBeDefined();
    await ReactTestRenderer.act(async () => { tab(root, 'Alerts').props.onPress(); });
    await ReactTestRenderer.act(async () => { press(root, 'Triggered')(); });
    expect(root.findAllByType(Text).some(node => node.props.children?.[0] === 'At or below')).toBe(true);
    await ReactTestRenderer.act(async () => { press(root, 'New alert')(); });
    await ReactTestRenderer.act(async () => { press(root, 'Select NVDAx')(); });
    const threshold = root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === 'Price threshold in USD');
    await ReactTestRenderer.act(async () => { threshold!.props.onChangeText('130'); });
    await ReactTestRenderer.act(async () => { action(root, 'Create alert')(); });
    expect(calls).toHaveBeenCalledWith(base + '/v1/alerts', expect.objectContaining({
      method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer firebase-guest-id-token' }),
      body: JSON.stringify({ mint, direction: 'above', threshold: 130 }),
    }));
    expect(root.findAllByType(Modal)).toHaveLength(0);
    await ReactTestRenderer.act(async () => { tab(root, 'Stocks').props.onPress(); });
    const stock = root.findAll(node => typeof node.props.onPress === 'function' && node.props.accessibilityLabel === 'NVDAx, NVIDIA')[0];
    expect(stock).toBeDefined();
    await ReactTestRenderer.act(async () => { stock!.props.onPress(); });
    expect(calls).toHaveBeenCalledWith(base + '/v1/stocks/' + mint + '/chart?interval=1h', expect.anything());
    await ReactTestRenderer.act(async () => { tab(root, '4h').props.onPress(); });
    expect(tab(root, '4h').props.accessibilityState.selected).toBe(true);
    expect(calls).toHaveBeenCalledWith(base + '/v1/stocks/' + mint + '/chart?interval=4h', expect.anything());
    expect(press(root, 'Remove from watchlist')).toBeDefined();
    jest.useFakeTimers();
    const advance = async (ms: number) => {
      await ReactTestRenderer.act(async () => { await jest.advanceTimersByTimeAsync(ms); });
    };
    const swap = () => root.findAllByType(Action).find(node => node.props.label === 'Swap')!;
    const hasText = (content: string) => root.findAllByType(Text).some(node => node.props.children === content);
    await ReactTestRenderer.act(async () => { press(root, 'Sell')(); });
    expect(swapAmount(root, 'NVDAx')).toBe('0');
    expect(calls).not.toHaveBeenCalledWith(base + '/v1/swap/build', expect.anything());
    await ReactTestRenderer.act(async () => { press(root, '25%')(); });
    expect(swapAmount(root, 'NVDAx')).toBe('0.5');
    await ReactTestRenderer.act(async () => { press(root, 'SOL')(); });
    expect(swapAmount(root, 'NVDAx')).toBe('0.5');
    await advance(500);
    expect(calls).toHaveBeenCalledWith(base + '/v1/swap/build', expect.objectContaining({
      body: JSON.stringify({ inputMint: mint, outputMint: solMint, amount: '50000000', maxPlatformFeeBps: 100 }),
    }));
    expect(hasText('TabStocks fee (1%)')).toBe(true);
    expect(hasText('0.00010101 SOL')).toBe(true);
    await ReactTestRenderer.act(async () => { press(root, 'Close trade')(); });
    await advance(250);
    expect(root.findAllByType(Modal)).toHaveLength(0);
    await ReactTestRenderer.act(async () => { press(root, 'Buy')(); });
    const balanceLabels = root.findAll(node => node.props.accessibilityRole === 'radio').map(node => node.props.accessibilityValue.text);
    expect(balanceLabels).toEqual(expect.arrayContaining(['50 USDC available', '2.5 SOL available']));
    for (const key of ['1', '0', 'Decimal point', '6', 'Delete digit', '5']) {
      await ReactTestRenderer.act(async () => { press(root, key)(); });
    }
    expect(swapAmount(root, 'USDC')).toBe('10.5');
    expect(swap().props.disabled).toBe(true);
    await advance(499);
    expect(calls.mock.calls.filter(([url]) => url.endsWith('/v1/swap/build'))).toHaveLength(1);
    await advance(1);
    expect(calls).toHaveBeenCalledWith(base + '/v1/swap/build', expect.objectContaining({
      body: JSON.stringify({ inputMint: usdc, outputMint: mint, amount: '10500000', maxPlatformFeeBps: 100 }),
    }));
    expect(hasText('TabStocks fee (1%)')).toBe(true);
    expect(hasText('0.105 USDC')).toBe(true);
    expect(swap().props.disabled).toBe(false);
    expect(sendWalletSwap).not.toHaveBeenCalled();
    expect(calls).not.toHaveBeenCalledWith(base + '/v1/swap/execute', expect.anything());
    await ReactTestRenderer.act(async () => { press(root, 'Delete digit')(); });
    await ReactTestRenderer.act(async () => { press(root, '6')(); });
    expect(swapAmount(root, 'USDC')).toBe('10.6');
    expect(swap().props.disabled).toBe(true);
    await advance(500);
    expect(releaseOldQuote).toBeDefined();
    await ReactTestRenderer.act(async () => { press(root, 'SOL')(); });
    expect(swapAmount(root, 'SOL')).toBe('0');
    expect(swap().props.disabled).toBe(true);
    for (const key of ['2', 'Decimal point', '5']) {
      await ReactTestRenderer.act(async () => { press(root, key)(); });
    }
    await advance(500);
    expect(hasText('Lower the amount to leave enough SOL for fees.')).toBe(true);
    expect(swap().props.disabled).toBe(true);
    await ReactTestRenderer.act(async () => { press(root, 'MAX')(); });
    expect(swapAmount(root, 'SOL')).toBe('2.495');
    await advance(500);
    expect(calls).toHaveBeenCalledWith(base + '/v1/swap/build', expect.objectContaining({
      body: JSON.stringify({ inputMint: solMint, outputMint: mint, amount: '2495000000', maxPlatformFeeBps: 100 }),
      headers: expect.objectContaining({ Authorization: 'Bearer api-session' }),
    }));
    expect(swap().props.disabled).toBe(false);
    await ReactTestRenderer.act(async () => { releaseOldQuote!(); });
    expect(hasText('0.1')).toBe(true);
    expect(hasText('0.19')).toBe(false);
    expect(swap().props.disabled).toBe(false);
    await advance(45000);
    expect(swap().props.disabled).toBe(true);
    await advance(500);
    expect(swap().props.disabled).toBe(false);
    await ReactTestRenderer.act(async () => { action(root, 'Swap')(); });
    expect(sendWalletSwap).toHaveBeenCalledWith(session, 'unsigned-transaction', 12345);
    expect(calls).not.toHaveBeenCalledWith(base + '/v1/swap/execute', expect.anything());
    expect(swap().props.disabled).toBe(true);
    await advance(23000);
    expect(hasText('Swap submitted. Waiting for Solana confirmation.')).toBe(true);
    expect(mockSignatureStatus).toHaveBeenCalledWith([submitted], { searchTransactionHistory: true });
    expect(sendWalletSwap).toHaveBeenCalledTimes(1);
    mockSignatureStatus.mockResolvedValue({ value: [{ err: null, confirmationStatus: 'confirmed' }] });
    await ReactTestRenderer.act(async () => { action(root, 'Check status')(); });
    expect(hasText('Swap confirmed.')).toBe(true);
    expect(swapAmount(root, 'SOL')).toBe('0');
    expect(sendWalletSwap).toHaveBeenCalledTimes(1);
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    jest.useRealTimers();
    platform.restore();
    global.fetch = savedFetch;
  }
});

test.each([
  ['ios', false], ['android', false], ['android', true],
] as const)('uses guest alerts on %s with Seeker available %s', async (os, hasSeeker) => {
  const platform = jest.replaceProperty(Platform, 'OS', os);
  const savedFetch = global.fetch;
  const guestToken = 'firebase-guest-id-token';
  const device = 'guest-fcm-registration-token';
  const created: PriceAlert = { id: 'my-price-alert', mint, direction: 'above', threshold: 130, createdAt: 1730000000000 };
  let guestAlerts: PriceAlert[] = [];
  let guestSessionExpired = false;
  jest.mocked(seekerAvailable).mockResolvedValue(hasSeeker);
  jest.mocked(connectWallet).mockClear().mockResolvedValue(session);
  jest.mocked(disconnectWallet).mockClear().mockResolvedValue(undefined);
  jest.mocked(signWalletMessage).mockResolvedValue('detached-signature');
  const retryGuest = jest.fn();
  jest.mocked(useGuestAlerts).mockImplementation(requested => ({ token: requested ? guestToken : undefined, retry: retryGuest }));
  const calls = jest.fn(async (_url: string, _options: RequestInit) => ({ ok: true, status: 200, json: async () => ({}) }));
  calls.mockImplementation(async (url, options) => {
    if (url === base + '/v1/stocks') return {
      ok: true, status: 200, json: async () => ({
        source: 'CoinGecko',
        stocks: [{ mint, ticker: 'NVDAx', name: 'NVIDIA xStock', priceUsd: 120, change24h: 1.2, volume24hUsd: 25 }],
      }),
    };
    if (url === base + '/v1/alerts') {
      if (options.method === 'POST') guestAlerts = [created];
      return { ok: true, status: 200, json: async () => options.method === 'POST' ? created : { alerts: guestAlerts } };
    }
    if (url === base + '/v1/alerts/' + created.id && guestSessionExpired) {
      guestSessionExpired = false;
      return { ok: false, status: 401, json: async () => ({ error: 'Invalid or expired alert authorization' }) };
    }
    if (url === base + '/v1/auth/challenge') return { ok: true, status: 200, json: async () => challenge };
    if (url === base + '/v1/auth/verify') return { ok: true, status: 200, json: async () => ({ token: 'wallet-api-session', wallet }) };
    if (url === base + '/v1/watchlist') return { ok: true, status: 200, json: async () => ({ mints: [] }) };
    return { ok: true, status: 204, json: async () => ({}) };
  });
  global.fetch = calls as unknown as typeof fetch;
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    expect(calls.mock.calls.every(([url]) => url === base + '/v1/stocks')).toBe(true);
    await ReactTestRenderer.act(async () => { tab(root, 'Alerts').props.onPress(); });
    const authorization = expect.objectContaining({ Authorization: 'Bearer ' + guestToken });
    expect(root.findByType(Notifications).props.visible).toBe(true);
    await ReactTestRenderer.act(async () => { root.findByType(Notifications).props.onToken(device); });
    expect(calls).toHaveBeenCalledWith(base + '/v1/devices', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ token: device }), headers: authorization,
    }));
    await ReactTestRenderer.act(async () => { press(root, 'New alert')(); });
    await ReactTestRenderer.act(async () => { press(root, 'Select NVDAx')(); });
    const threshold = root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === 'Price threshold in USD');
    await ReactTestRenderer.act(async () => { threshold!.props.onChangeText('130'); });
    await ReactTestRenderer.act(async () => { action(root, 'Create alert')(); });
    expect(calls).toHaveBeenCalledWith(base + '/v1/alerts', expect.objectContaining({
      method: 'POST', headers: authorization, body: JSON.stringify({ mint, direction: 'above', threshold: 130 }),
    }));
    expect(connectWallet).not.toHaveBeenCalled();
    expect(calls.mock.calls.some(([url]) => /\/v1\/(auth|watchlist|swap)(\/|$)/.test(url))).toBe(false);

    if (hasSeeker) {
      await ReactTestRenderer.act(async () => { tab(root, 'Wallet').props.onPress(); });
      await ReactTestRenderer.act(async () => { action(root, 'Connect with Seeker')(); });
      expect(connectWallet).toHaveBeenCalledTimes(1);
      await ReactTestRenderer.act(async () => { tab(root, 'Alerts').props.onPress(); });
      guestSessionExpired = true;
      await ReactTestRenderer.act(async () => { press(root, 'Remove NVDAx alert')(); });
      expect(retryGuest).toHaveBeenCalledTimes(1);
      await ReactTestRenderer.act(async () => { tab(root, 'Wallet').props.onPress(); });
      expect(root.findAllByType(Action).some(node => node.props.label === 'Sign in with Seeker')).toBe(false);
      expect(root.findAll(node => node.props.accessibilityLabel === 'Disconnect')).toHaveLength(0);
      await ReactTestRenderer.act(async () => { press(root, 'Wallet options')(); });
      await ReactTestRenderer.act(async () => { press(root, 'Disconnect')(); });
      expect(disconnectWallet).toHaveBeenCalledTimes(1);
      expect(root.findByType(WalletScreen).props.owner).toBeUndefined();
      expect(action(root, 'Connect with Seeker')).toBeDefined();
      expect(await AsyncStorage.getItem('tabstocks.seeker.walletAddress.v1')).toBe('forgotten');
      await ReactTestRenderer.act(async () => { tab(root, 'Alerts').props.onPress(); });
      expect(calls.mock.calls.filter(([url]) => url === base + '/v1/devices')).toHaveLength(1);
      expect(calls.mock.calls.filter(([url]) => url === base + '/v1/alerts').every(([, options]) =>
        (options.headers as Record<string, string>).Authorization === 'Bearer ' + guestToken)).toBe(true);
    }

    await ReactTestRenderer.act(async () => { press(root, 'Remove NVDAx alert')(); });
    expect(calls).toHaveBeenCalledWith(base + '/v1/alerts/' + created.id, expect.objectContaining({
      method: 'DELETE', headers: authorization,
    }));
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    global.fetch = savedFetch;
    platform.restore();
  }
});

test('remembers the portfolio before sign-in and can clear it through Wallet options after a cold launch', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  jest.mocked(seekerAvailable).mockResolvedValue(true);
  jest.mocked(connectWallet).mockClear().mockResolvedValue(session);
  jest.mocked(disconnectWallet).mockClear().mockResolvedValue(undefined);
  jest.mocked(signWalletMessage).mockClear().mockRejectedValueOnce(new Error('Signature cancelled'));
  const market = jest.spyOn(api, 'markets').mockResolvedValue({
    stocks: [{ mint, ticker: 'NVDAX', name: 'NVIDIA xStock', issuer: 'xStocks', assetType: 'stock', priceUsd: 120, change24h: 1.2, volume24hUsd: 25 }],
    source: 'CoinGecko', fetchedAt: '2026-12-06T10:30:00Z', stale: false,
  });
  const authChallenge = jest.spyOn(api, 'challenge').mockResolvedValue(challenge);
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    await ReactTestRenderer.act(async () => { tab(app!.root, 'Wallet').props.onPress(); });
    await ReactTestRenderer.act(async () => { action(app!.root, 'Connect with Seeker')(); });
    expect(await AsyncStorage.getItem('tabstocks.seeker.walletAddress.v1')).toBe(wallet);
    expect(signWalletMessage).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => { app!.unmount(); });

    jest.mocked(restoreWalletAddress).mockClear().mockResolvedValue(session.address);
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    await ReactTestRenderer.act(async () => { tab(app!.root, 'Wallet').props.onPress(); });
    const root = app!.root;
    expect(root.findByType(WalletScreen).props.owner).toBe(wallet);
    const labels = root.findAllByType(Text).map(node => node.props.children);
    expect(labels).toEqual(expect.arrayContaining(['$240.00', '2.5', '50', 'NVDAX']));
    expect(labels).not.toContain('View only');
    expect(root.findAllByType(Action).some(node => node.props.label === 'Connect with Seeker')).toBe(false);
    expect(restoreWalletAddress).not.toHaveBeenCalled();
    expect(connectWallet).toHaveBeenCalledTimes(1);
    expect(authChallenge).toHaveBeenCalledTimes(1);
    expect(signWalletMessage).toHaveBeenCalledTimes(1);

    expect(root.findAll(node => node.props.accessibilityLabel === 'Disconnect')).toHaveLength(0);
    await ReactTestRenderer.act(async () => { press(root, 'Wallet options')(); });
    await closePopup(root, press(root, 'Cancel wallet options'));
    expect(root.findByType(WalletScreen).props.owner).toBe(wallet);
    await ReactTestRenderer.act(async () => { press(root, 'Wallet options')(); });
    await ReactTestRenderer.act(async () => { press(root, 'Disconnect')(); });
    expect(disconnectWallet).toHaveBeenCalledTimes(1);
    expect(root.findAllByType(Modal)).toHaveLength(0);
    expect(root.findByType(WalletScreen).props.owner).toBeUndefined();
    await ReactTestRenderer.act(async () => { app!.unmount(); });
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    await ReactTestRenderer.act(async () => { tab(app!.root, 'Wallet').props.onPress(); });
    expect(app!.root.findByType(WalletScreen).props.owner).toBeUndefined();
    expect(restoreWalletAddress).not.toHaveBeenCalled();
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    market.mockRestore();
    authChallenge.mockRestore();
    platform.restore();
  }
});

test('imports an older cached Seeker address without connecting or signing', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  jest.mocked(seekerAvailable).mockResolvedValue(true);
  jest.mocked(connectWallet).mockClear();
  jest.mocked(signWalletMessage).mockClear();
  jest.mocked(restoreWalletAddress).mockResolvedValue(session.address);
  const market = jest.spyOn(api, 'markets').mockResolvedValue({
    stocks: [], source: 'CoinGecko', fetchedAt: '2026-12-06T10:30:00Z', stale: false,
  });
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    await ReactTestRenderer.act(async () => { tab(app!.root, 'Wallet').props.onPress(); });
    expect(app!.root.findByType(WalletScreen).props.owner).toBe(wallet);
    expect(await AsyncStorage.getItem('tabstocks.seeker.walletAddress.v1')).toBe(wallet);
    expect(connectWallet).not.toHaveBeenCalled();
    expect(signWalletMessage).not.toHaveBeenCalled();
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    market.mockRestore();
    platform.restore();
  }
});

test('opens the trade from a saved portfolio and connects only after Buy is pressed', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  await AsyncStorage.setItem('tabstocks.seeker.walletAddress.v1', wallet);
  jest.mocked(seekerAvailable).mockResolvedValue(true);
  jest.mocked(connectWallet).mockClear().mockResolvedValue(session);
  jest.mocked(signWalletMessage).mockClear().mockResolvedValue('detached-signature');
  jest.mocked(sendWalletSwap).mockClear();
  const stock: Stock = {
    mint, ticker: 'NVDAX', name: 'NVIDIA xStock', issuer: 'xStocks', assetType: 'stock',
    priceUsd: 120, change24h: 1.2, volume24hUsd: 25,
  };
  const fetchedAt = '2026-12-06T10:30:00Z';
  const market = jest.spyOn(api, 'markets').mockResolvedValue({ stocks: [stock], source: 'CoinGecko', fetchedAt, stale: false });
  const chart = jest.spyOn(api, 'chart').mockResolvedValue({ candles: [], source: 'CoinGecko', fetchedAt, stale: false });
  const authChallenge = jest.spyOn(api, 'challenge').mockResolvedValue(challenge);
  const verify = jest.spyOn(api, 'verify').mockResolvedValue({ token: 'wallet-api-session', wallet });
  const watchlist = jest.spyOn(api, 'watchlist').mockResolvedValue({ mints: [] });
  const order = jest.spyOn(api, 'buildSwap');
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    await ReactTestRenderer.act(async () => { tab(root, 'Wallet').props.onPress(); });
    expect(root.findByType(WalletScreen).props.owner).toBe(wallet);
    await ReactTestRenderer.act(async () => { root.findByType(WalletScreen).props.onOpenStock(mint); });
    expect(connectWallet).not.toHaveBeenCalled();
    expect(authChallenge).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => { press(root, 'Buy')(); });
    expect(connectWallet).toHaveBeenCalledTimes(1);
    expect(signWalletMessage).toHaveBeenCalledWith(session, challenge.message);
    expect(swapAmount(root, 'USDC')).toBe('0');
    expect(order).not.toHaveBeenCalled();
    expect(sendWalletSwap).not.toHaveBeenCalled();
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    market.mockRestore();
    chart.mockRestore();
    authChallenge.mockRestore();
    verify.mockRestore();
    watchlist.mockRestore();
    order.mockRestore();
    platform.restore();
  }
});

test('syncs favorites with the existing PUT API when the server does not yet support PATCH', async () => {
  const savedFetch = global.fetch;
  const calls = jest.fn()
    .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ error: 'Route not found' }) })
    .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ mints: [mint] }) });
  global.fetch = calls;
  try {
    await expect(api.changeWatchlist('wallet-session', { add: [mint], remove: [] }, [mint])).resolves.toEqual({ mints: [mint] });
    expect(calls).toHaveBeenNthCalledWith(2, base + '/v1/watchlist', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ mints: [mint] }),
      headers: expect.objectContaining({ Authorization: 'Bearer wallet-session' }),
    }));
  } finally {
    global.fetch = savedFetch;
  }
});

test.each([
  { status: 404, error: 'No Solana trading pool for this stock', history: [138, 139, 137], label: '7-day price history', retry: false },
  { status: 404, error: 'No Solana trading pool for this stock', history: null, label: 'Price history unavailable', retry: false },
  { status: 503, error: 'Prices unavailable', history: [138, 139, 137], label: 'Chart unavailable.', retry: true },
])('uses the correct chart state for "$label"', async ({ status, error, history, label, retry }) => {
  const savedFetch = global.fetch;
  const selected: Stock = {
    mint, ticker: 'NVDA', name: 'NVIDIA (Securitize Tokenized Stock)', issuer: 'Securitize', assetType: 'stock',
    priceUsd: 138, change24h: 0, volume24hUsd: 0, trend7d: history,
  };
  const snapshot = { source: 'CoinGecko', fetchedAt: '2026-12-06T00:00:00Z', stocks: [selected], stale: false };
  const fetchChart = jest.fn().mockResolvedValue({ ok: false, status, json: async () => ({ error }) });
  global.fetch = fetchChart;
  let chart: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { chart = ReactTestRenderer.create(<MarketChart stock={selected} snapshot={snapshot} version={0} />); });
    const root = chart!.root;
    expect(root.findAllByType(Text).some(node => node.props.children === label)).toBe(true);
    expect(root.findAllByType(Action).some(node => node.props.label === 'Retry chart')).toBe(retry);
    expect(root.findAll(node => node.props.accessibilityLabel === 'Chart timeframe').length > 0).toBe(retry);
    const historyChart = root.findAll(node => node.props.accessibilityLabel === 'Price history from $137.00 to $139.00');
    expect(historyChart.length > 0).toBe(status === 404 && history !== null);
    if (status === 404) {
      await ReactTestRenderer.act(async () => { chart!.update(<MarketChart stock={selected} snapshot={snapshot} version={1} />); });
      expect(fetchChart).toHaveBeenCalledTimes(1);
    }
  } finally {
    await ReactTestRenderer.act(async () => { chart?.unmount(); });
    global.fetch = savedFetch;
  }
});

test.each([false, true])('shows and retries branded loading when Reduce Motion is %s', async reduceMotion => {
  const savedFetch = global.fetch;
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(reduceMotion);
  const responses: ((response: Pick<Response, 'ok' | 'status' | 'json'>) => void)[] = [];
  global.fetch = jest.fn().mockImplementation(() => new Promise(resolve => responses.push(resolve)));
  const loop = jest.spyOn(Animated, 'loop');
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    expect(root.findAllByType(StocksLoading)).toHaveLength(1);
    expect(root.findAll(node => node.props.accessibilityLabel === 'Loading stock prices').length).toBeGreaterThan(0);
    expect(loop).toHaveBeenCalledTimes(reduceMotion ? 0 : 1);

    await ReactTestRenderer.act(async () => {
      responses.shift()!({ ok: false, status: 503, json: async () => ({ error: 'Prices unavailable' }) });
    });
    expect(root.findAllByType(StocksLoading)).toHaveLength(0);
    await ReactTestRenderer.act(async () => { action(root, 'Retry market data')(); });
    expect(root.findAllByType(StocksLoading)).toHaveLength(1);

    await ReactTestRenderer.act(async () => {
      responses.shift()!({ ok: true, status: 200, json: async () => ({
        stocks: [{ mint, ticker: 'NVDAx', name: 'NVIDIA xStock', priceUsd: 120, change24h: 1.2 }],
        source: 'CoinGecko',
      }) });
    });
    expect(root.findAllByType(StocksLoading)).toHaveLength(0);
    expect(press(root, 'NVDAx, NVIDIA')).toBeDefined();
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    loop.mockRestore();
    global.fetch = savedFetch;
  }
});

test('applies asset type and provider from a single Stocks popup, with search, cancel, and reset', async () => {
  const rows = [
    { mint: 'nvidia-xstocks', ticker: 'NVDAX', name: 'NVIDIA xStock', issuer: 'xStocks', assetType: 'stock' },
    { mint: 'nvidia-ondo', ticker: 'NVDAON', name: 'NVIDIA (Ondo Tokenized Stock)', issuer: 'Ondo Finance', assetType: 'stock' },
    { mint: 'qqq-ondo', ticker: 'QQQON', name: 'Invesco QQQ ETF (Ondo Tokenized ETF)', issuer: 'Ondo Finance', assetType: 'etf' },
    { mint: 'spy-ondo', ticker: 'SPYON', name: 'SPDR S&P 500 ETF (Ondo Tokenized)', issuer: 'Ondo Finance', assetType: 'etf' },
    { mint: 'nvidia-securitize', ticker: 'NVDA', name: 'NVIDIA (Securitize Tokenized Stock)', issuer: 'Securitize', assetType: 'stock' },
    { mint: 'nvidia-backpack', ticker: 'NVDA', name: 'Nvidia (Backpack Securities)', assetId: 'nvidia', issuer: 'Backpack Securities', assetType: 'stock' },
    { mint: 'qqq-backpack', ticker: 'QQQ', name: 'Invesco QQQ Trust (Backpack Securities)', issuer: 'Backpack Securities', assetType: 'etf' },
    { mint: 'qqq-xstocks', ticker: 'QQQX', name: 'Nasdaq xStock', assetId: 'invesco-qqq-etf', issuer: 'xStocks', assetType: 'etf' },
  ].map(row => ({ ...row, priceUsd: 120, change24h: 1.2, volume24hUsd: 25 }));
  const savedFetch = global.fetch;
  jest.mocked(seekerAvailable).mockResolvedValue(false);
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({
    stocks: rows, source: 'CoinGecko', fetchedAt: '2026-12-06T10:30:00Z',
  }) });
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    const visible = () => root.findByType(FlatList).props.data as MarketCard[];
    const shownMints = () => visible().flatMap(card => card.listings.map(row => row.mint));
    const search = () => root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === 'Search stocks')!;
    const header = () => root.findByType(BoardHeader);
    const filterButton = () => header().findAll(node => node.props.accessibilityLabel === 'Filter stocks')[0];
    const openFilters = () => ReactTestRenderer.act(async () => { press(root, 'Filter stocks')(); });
    const choose = (label: string) => ReactTestRenderer.act(async () => { press(root, label)(); });
    const apply = () => closePopup(root, action(root, 'Apply filters'));

    expect(visible()).toHaveLength(3);
    expect(header().findByType(Image).props.accessibilityLabel).toBe('TabStocks');
    expect(header().findAllByType(Text).map(node => node.props.children)).toEqual(['Market data by CoinGecko']);
    expect(filterButton().props.accessibilityValue.text).toBe('No active filters');
    const cardText = root.findAllByType(Text).map(node => node.props.children);
    expect(cardText.filter(label => label === 'NVIDIA')).toHaveLength(1);
    expect(cardText.filter(label => label === 'Invesco QQQ Trust')).toHaveLength(1);
    expect(cardText).not.toContain('xStocks');
    expect(cardText).not.toContain('Backpack Securities');
    await ReactTestRenderer.act(async () => { search().props.onChangeText('invesco'); });
    expect(shownMints()).toEqual(['qqq-ondo', 'qqq-backpack', 'qqq-xstocks']);
    await ReactTestRenderer.act(async () => { search().props.onChangeText('NVDAON'); });
    expect(shownMints()).toEqual(['nvidia-xstocks', 'nvidia-ondo', 'nvidia-securitize', 'nvidia-backpack']);
    await ReactTestRenderer.act(async () => { search().props.onChangeText(''); });
    for (const issuer of ['xStocks', 'Ondo Finance', 'Securitize', 'Backpack Securities']) {
      await openFilters();
      await choose(issuer);
      await apply();
      expect(shownMints()).toEqual(rows.filter(row => row.issuer === issuer).map(row => row.mint));
    }
    await openFilters();
    await choose('All providers');
    await apply();
    expect(visible()).toHaveLength(3);

    await openFilters();
    await choose('Ondo Finance');
    await choose('ETFs only');
    expect(root.findAllByType(Modal)).toHaveLength(1);
    expect(visible()).toHaveLength(3);
    await apply();
    expect(shownMints()).toEqual(['qqq-ondo', 'spy-ondo']);
    expect(filterButton().props.accessibilityValue.text).toBe('ETFs, Ondo Finance');
    await ReactTestRenderer.act(async () => { search().props.onChangeText('qqq'); });
    expect(shownMints()).toEqual(['qqq-ondo']);

    await openFilters();
    await choose('Securitize');
    await closePopup(root, press(root, 'Close filters'));
    expect(shownMints()).toEqual(['qqq-ondo']);

    await openFilters();
    await ReactTestRenderer.act(async () => { action(root, 'Reset')(); });
    await apply();
    expect(shownMints()).toEqual(['qqq-ondo', 'qqq-backpack', 'qqq-xstocks']);
    expect(search().props.value).toBe('qqq');

    await openFilters();
    await choose('Securitize');
    await apply();
    expect(visible()).toHaveLength(0);
    await ReactTestRenderer.act(async () => { action(root, 'Reset filters')(); });
    expect(visible()).toHaveLength(3);
    expect(search().props.value).toBe('');
    expect(filterButton().props.accessibilityValue.text).toBe('No active filters');
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    global.fetch = savedFetch;
  }
});

test('picks an exact token from the grouped stock before opening the chart or quick actions', async () => {
  const savedFetch = global.fetch;
  const platform = jest.replaceProperty(Platform, 'OS', 'ios');
  const ondoMint = 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB';
  const rows = [
    { mint, ticker: 'NVDAX', name: 'NVIDIA xStock', assetId: 'nvidia', issuer: 'xStocks', assetType: 'stock', priceUsd: 120, change24h: 1, volume24hUsd: 100 },
    { mint: ondoMint, ticker: 'NVDAON', name: 'NVIDIA (Ondo Tokenized Stock)', issuer: 'Ondo Finance', assetType: 'stock', priceUsd: 121, change24h: -1.5, volume24hUsd: 10000 },
  ];
  const calls = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({
    stocks: rows, source: 'CoinGecko', candles: [],
  }) });
  global.fetch = calls;
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    const card = root.findAll(node => node.props.accessibilityLabel === 'NVIDIA, NVDA, 2 listings' && typeof node.props.onLongPress === 'function')[0];
    expect(card.props.accessibilityValue.text).toContain('$121.00, 24h change -1.50%, provider Ondo Finance');

    await ReactTestRenderer.act(async () => { card.props.onLongPress(); });
    expect(press(root, 'Ondo Finance, NVDAON')).toBeDefined();
    expect(root.findAllByType(Text).some(node => node.props.children === 'NVDA · Choose a provider for quick actions')).toBe(true);
    await closePopup(root, press(root, 'Close provider picker'));
    expect(root.findAllByType(MarketChart)).toHaveLength(0);

    await ReactTestRenderer.act(async () => { card.props.onLongPress(); });
    await closePopup(root, press(root, 'Ondo Finance, NVDAON'), 1);
    expect(root.findAllByType(Text).some(node => node.props.children === 'NVDAON')).toBe(true);
    await closePopup(root, press(root, 'Close quick actions'));

    await ReactTestRenderer.act(async () => { card.props.onPress(); });
    expect(press(root, 'xStocks, NVDAX')).toBeDefined();
    const ondo = root.findAll(node => node.props.accessibilityLabel === 'Ondo Finance, NVDAON' && typeof node.props.onPress === 'function')[0];
    expect(ondo.props.accessibilityValue.text).toContain('24-hour volume $10K');
    await closePopup(root, ondo.props.onPress);
    expect(root.findByType(MarketChart).props.stock.mint).toBe(ondoMint);
    expect(calls.mock.calls.some(([url]) => url.startsWith(`${base}/v1/stocks/${ondoMint}/chart?`))).toBe(true);
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    global.fetch = savedFetch;
    platform.restore();
  }
});

test('keeps different share classes, asset types and conflicting asset IDs separate', () => {
  const aShare = { mint: 'class-a-x', issuer: 'xStocks', ticker: 'GOOGLX', name: 'Alphabet xStock', assetId: 'alphabet-class-a', assetType: 'stock', priceUsd: 100, change24h: 0, volume24hUsd: 100 };
  const separate = [
    { ...aShare, mint: 'class-c-ondo', issuer: 'Ondo Finance', ticker: 'GOOGON', assetId: 'alphabet-class-c' },
    { ...aShare, mint: 'unverified', issuer: 'Backpack Securities', ticker: 'GOOGL', assetId: undefined },
    { ...aShare, mint: 'different-id', issuer: 'Securitize', ticker: 'GOOGL', assetId: 'other-asset' },
    { ...aShare, mint: 'etf', assetType: 'etf' },
  ];
  expect(marketCards([aShare, ...separate], '', defaultMarketFilters).map(card => card.listings.map(row => row.mint)))
    .toEqual([[aShare.mint], ...separate.map(stock => [stock.mint])]);
});

test('keeps guest favorites after relaunch and makes them removable without a wallet', async () => {
  const savedFetch = global.fetch;
  const platform = jest.replaceProperty(Platform, 'OS', 'ios');
  const calls = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({
    stocks: [{ mint, ticker: 'NVDAx', name: 'NVIDIA xStock', priceUsd: 120, change24h: 1.2, volume24hUsd: 25 }],
    source: 'CoinGecko', candles: [],
  }) });
  global.fetch = calls;
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    await ReactTestRenderer.act(async () => { press(app!.root, 'NVDAx, NVIDIA')(); });
    await ReactTestRenderer.act(async () => { press(app!.root, 'Save to watchlist')(); });
    await ReactTestRenderer.act(async () => { app!.unmount(); });
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    await ReactTestRenderer.act(async () => { tab(root, 'Watchlist').props.onPress(); });
    await ReactTestRenderer.act(async () => { press(root, 'NVDAx, NVIDIA')(); });
    await ReactTestRenderer.act(async () => { press(root, 'Remove from watchlist')(); });
    await ReactTestRenderer.act(async () => { press(root, 'Back to Watchlist')(); });
    expect(action(root, 'Browse stocks')).toBeDefined();
    expect(calls.mock.calls.every(([url]) => url.startsWith(base + '/v1/stocks'))).toBe(true);
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    global.fetch = savedFetch;
    platform.restore();
  }
});

test.each(['ios', 'android'] as const)('creates a price alert from the stock popup on %s', async os => {
  const platform = jest.replaceProperty(Platform, 'OS', os);
  const stock: Stock = {
    mint, ticker: 'NVDAx', name: 'NVIDIA xStock', priceUsd: 120, change24h: 1.2, volume24hUsd: 25,
    assetType: 'stock', issuer: 'xStocks',
  };
  const input = { mint, direction: 'below', threshold: 119.5 } as const;
  const guestToken = 'firebase-guest-id-token';
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  const markets = jest.spyOn(api, 'markets').mockResolvedValue({ stocks: [stock], source: 'CoinGecko', fetchedAt: '2026-12-06T10:30:00Z', stale: false });
  const chart = jest.spyOn(api, 'chart').mockResolvedValue({ candles: [], source: 'CoinGecko', fetchedAt: '2026-12-06T10:30:00Z', stale: false });
  const list = jest.spyOn(api, 'alerts').mockResolvedValue({ alerts: [] });
  const create = jest.spyOn(api, 'createAlert').mockRejectedValueOnce(new Error('Could not save your alert.'))
    .mockResolvedValueOnce({ ...input, id: 'my-price-alert' });
  jest.mocked(useGuestAlerts).mockImplementation(requested => ({ token: requested ? guestToken : undefined, retry: jest.fn() }));
  jest.mocked(seekerAvailable).mockResolvedValue(false);
  jest.mocked(connectWallet).mockClear();
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App initialAlertMint={mint} />); });
    const root = app!.root;
    const marketChart = root.findByType(MarketChart);
    expect(root.findAllByType(Modal)).toHaveLength(0);
    expect(root.findAllByType(Action).some(node => node.props.label === 'Set price alert')).toBe(false);
    expect(press(root, 'Save to watchlist')).toBeDefined();

    await ReactTestRenderer.act(async () => { press(root, 'Set price alert')(); });
    const popup = root.findByType(Modal);
    const threshold = popup.findByType(TextInput);
    expect(threshold.props.accessibilityLabel).toBe('Price threshold in USD');
    expect(popup.findAllByType(Action).find(node => node.props.label === 'Create alert')?.props.disabled).toBe(true);
    expect(list).toHaveBeenCalledWith(guestToken);
    if (os === 'ios') {
      expect(root.findAll(node => node.props.screenId === mint && typeof node.props.onDismissed === 'function')[0].props.gestureEnabled).toBe(false);
    }

    await ReactTestRenderer.act(async () => { action(popup, 'Below')(); threshold.props.onChangeText('119,5'); });
    await ReactTestRenderer.act(async () => { action(popup, 'Create alert')(); });
    expect(create).toHaveBeenCalledWith(guestToken, input);
    expect(popup.findAllByType(Text).some(node => node.props.children === 'Could not save your alert.')).toBe(true);
    expect(threshold.props.value).toBe('119,5');

    await ReactTestRenderer.act(async () => { action(popup, 'Create alert')(); });
    expect(root.findAllByType(Modal)).toHaveLength(0);
    expect(root.findByType(MarketChart)).toBe(marketChart);
    expect(announce).toHaveBeenCalledWith('Price alert created');
    expect(root.findAll(node => node.props.accessibilityLabel === 'Set price alert')
      .some(node => node.props.accessibilityHint?.includes('active price alert'))).toBe(true);
    expect(connectWallet).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => { press(root, 'Set price alert')(); });
    expect(root.findByType(Modal).findByType(TextInput).props.value).toBe('');
    await closePopup(root, os === 'android' ? root.findByType(Modal).props.onRequestClose : press(root, 'Close price alert'));
    expect(root.findByType(MarketChart)).toBe(marketChart);
    expect(create).toHaveBeenCalledTimes(2);
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    for (const mock of [announce, markets, chart, list, create]) mock.mockRestore();
    platform.restore();
  }
});

test('keeps the filtered list mounted when the iOS stack dismisses a stock', async () => {
  const savedFetch = global.fetch;
  const platform = jest.replaceProperty(Platform, 'OS', 'ios');
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({
    stocks: [{ mint, ticker: 'NVDAx', name: 'NVIDIA xStock', priceUsd: 120, change24h: 1.2, volume24hUsd: 25 }],
    source: 'CoinGecko', candles: [[1730000000, 119, 121, 118, 120, 25]],
  }) });
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;

  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    const board = root.findByType(BoardHeader);
    const list = root.findByType(FlatList);
    await ReactTestRenderer.act(async () => { board.props.onSearch('NVIDIA'); });
    await ReactTestRenderer.act(async () => { press(root, 'NVDAx, NVIDIA')(); });

    const detail = root.findAll(node => node.props.screenId === mint && typeof node.props.onDismissed === 'function')[0];
    expect(detail.props.gestureEnabled).toBe(true);
    expect(detail.props.fullScreenSwipeEnabled).toBe(false);
    expect(root.findByType(FlatList)).toBe(list);
    expect(root.findByType(BoardHeader)).toBe(board);
    expect(board.props.query).toBe('NVIDIA');

    await ReactTestRenderer.act(async () => { detail.props.onDismissed(); });
    expect(root.findAll(node => node.props.screenId === mint)).toHaveLength(0);
    expect(root.findByType(FlatList)).toBe(list);
    expect(tab(root, 'Stocks').props.accessibilityState.selected).toBe(true);
    expect(board.props.query).toBe('NVIDIA');
    expect(press(root, 'NVDAx, NVIDIA')).toBeDefined();
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    global.fetch = savedFetch;
    platform.restore();
  }
});

test('keeps market data and shows Wallet without a Legal section on incompatible Android devices', async () => {
  jest.mocked(seekerAvailable).mockResolvedValue(false);
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  const savedFetch = global.fetch;
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ stocks: [], source: 'CoinGecko' }) });
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    expect(root.findAllByType(Action).some(node => node.props.label === 'Connect with Seeker')).toBe(false);
    expect(root.findAllByType(TextInput).some(node => node.props.accessibilityLabel === 'Search stocks')).toBe(true);
    await ReactTestRenderer.act(async () => { tab(root, 'Wallet').props.onPress(); });
    expect(root.findAllByType(Action).some(node => node.props.label === 'Connect with Seeker')).toBe(false);
    expect(tab(root, 'Wallet').props.accessibilityState.selected).toBe(true);
    const labels = root.findAllByType(Text).map(node => node.props.children);
    expect(labels).toContain('Seeker Wallet');
    expect(labels).not.toContain('Legal');
    expect(labels).not.toContain('Privacy Policy');
    expect(labels).not.toContain('Terms of Use');
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    global.fetch = savedFetch;
    platform.restore();
  }
});

test.each(['cold', 'warm'])('opens the widget stock on a %s launch', async launch => {
  const url = 'tabstocks://stock/' + mint;
  const stock: Stock = {
    mint, ticker: 'NVDAX', name: 'NVIDIA xStock', issuer: 'xStocks', assetType: 'stock',
    priceUsd: 140, change24h: 1.2, volume24hUsd: 25,
  };
  const fetchedAt = '2026-12-06T10:30:00Z';
  const market = jest.spyOn(api, 'markets').mockResolvedValue({
    stocks: [stock], source: 'CoinGecko', fetchedAt, stale: false,
  });
  const chart = jest.spyOn(api, 'chart').mockResolvedValue({
    candles: [], source: 'CoinGecko', fetchedAt, stale: false,
  });
  const initial = jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(launch === 'cold' ? url : null);
  const remove = jest.fn();
  let dispatchURL: ((event: { url: string }) => void) | undefined;
  const listener = jest.spyOn(Linking, 'addEventListener').mockImplementation((_event, handler) => {
    dispatchURL = handler;
    return { remove };
  });
  jest.mocked(seekerAvailable).mockResolvedValue(false);
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    if (launch === 'warm') {
      await ReactTestRenderer.act(async () => { dispatchURL?.({ url: 'https://tabstocks.app/stock/' + mint }); });
      expect(app!.root.findAllByType(MarketChart)).toHaveLength(0);
      await ReactTestRenderer.act(async () => { dispatchURL?.({ url }); });
    }
    expect(app!.root.findByType(MarketChart).props.stock.mint).toBe(mint);
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    listener.mockRestore();
    initial.mockRestore();
    market.mockRestore();
    chart.mockRestore();
  }
  expect(remove).toHaveBeenCalledTimes(1);
});
