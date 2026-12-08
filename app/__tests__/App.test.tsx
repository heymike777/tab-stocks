import React from 'react';
import type { Signature } from '@solana/kit';
import ReactTestRenderer, { type ReactTestInstance } from 'react-test-renderer';
import { AccessibilityInfo, FlatList, Linking, Modal, Platform, Text, TextInput } from 'react-native';
import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native';
import App from '../App';
import { api, solMint, type Stock } from '../api';
import { Action } from '../interface';
import { MarketChart } from '../Markets';
import { useGuestAlerts } from '../useGuestAlerts';
import { connectWallet, seekerAvailable, sendWalletSwap, signWalletMessage, type WalletSession } from '../wallet';

jest.mock('../Notifications', () => ({ Notifications: () => null }));
jest.mock('../useGuestAlerts', () => ({ useGuestAlerts: jest.fn() }));

beforeEach(() => {
  jest.mocked(useGuestAlerts).mockReturnValue({ retry: jest.fn() });
});
jest.mock('../firebaseRuntime', () => ({ revokeNotificationRegistration: jest.fn() }));
jest.mock('@solana-mobile/seeker-connect-react-native', () => ({
  SeekerConnectButton: 'SeekerConnectButton',
}));
const mockSignatureStatus = jest.fn();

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
  connectWallet: jest.fn(),
  signWalletMessage: jest.fn(),
  sendWalletSwap: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) };
});

const mint = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh';
const wallet = '11111111111111111111111111111111';
const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const base = 'https://api.tabstocks.app';
const session = { address: wallet } as WalletSession;
const challenge = { challenge: 'challenge-id', message: 'exact server-issued text' };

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

async function closePopup(root: ReactTestInstance, label: string) {
  jest.useFakeTimers();
  try {
    await ReactTestRenderer.act(async () => {
      press(root, label)();
      jest.advanceTimersByTime(250);
    });
    expect(root.findAllByType(Modal)).toHaveLength(0);
  } finally {
    jest.useRealTimers();
  }
}

test('signs in with Seeker, saves a stock and swaps only with the current Jupiter quote', async () => {
  jest.mocked(seekerAvailable).mockResolvedValue(true);
  jest.mocked(connectWallet).mockResolvedValue(session);
  jest.mocked(signWalletMessage).mockResolvedValue('detached-signature');
  const submitted = '2'.repeat(88) as Signature;
  jest.mocked(sendWalletSwap).mockReset().mockResolvedValue(submitted);
  mockSignatureStatus.mockReset().mockResolvedValue({ value: [null] });
  const calls = jest.fn(async (_url: string, _options: RequestInit) => ({ ok: true, status: 200, json: async () => ({}) }));
  let releaseOldQuote: (() => void) | undefined;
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
      response = { mints: options.method === 'PUT' ? [mint] : [] };
    } else if (path === '/v1/alerts') {
      response = { alerts: [] };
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
    await ReactTestRenderer.act(async () => { tab(root, 'Wallet').props.onPress(); });
    await ReactTestRenderer.act(async () => { root.findByType(SeekerConnectButton).props.onPress(); });
    expect(connectWallet).toHaveBeenCalledWith();
    expect(signWalletMessage).toHaveBeenCalledWith(session, challenge.message);
    expect(calls).toHaveBeenCalledWith(base + '/v1/auth/verify', expect.objectContaining({
      body: JSON.stringify({ challenge: challenge.challenge, signature: 'detached-signature' }),
    }));
    await ReactTestRenderer.act(async () => { tab(root, 'Stocks').props.onPress(); });
    const stock = root.findAll(node => typeof node.props.onPress === 'function' && node.props.accessibilityLabel === 'NVDAx, NVIDIA xStock')[0];
    expect(stock).toBeDefined();
    await ReactTestRenderer.act(async () => { stock!.props.onPress(); });
    expect(calls).toHaveBeenCalledWith(base + '/v1/stocks/' + mint + '/chart?interval=1h', expect.anything());
    await ReactTestRenderer.act(async () => { tab(root, '4h').props.onPress(); });
    expect(tab(root, '4h').props.accessibilityState.selected).toBe(true);
    expect(calls).toHaveBeenCalledWith(base + '/v1/stocks/' + mint + '/chart?interval=4h', expect.anything());
    await ReactTestRenderer.act(async () => { press(root, 'Save to watchlist')(); });
    expect(calls).toHaveBeenCalledWith(base + '/v1/watchlist', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ mints: [mint] }),
      headers: expect.objectContaining({ Authorization: 'Bearer api-session' }),
    }));
    expect(press(root, 'Remove from watchlist')).toBeDefined();
    jest.useFakeTimers();
    const advance = async (ms: number) => {
      await ReactTestRenderer.act(async () => { jest.advanceTimersByTime(ms); });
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
    for (let elapsed = 0; elapsed < 25000; elapsed += 2500) await advance(2500);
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

test('filters Stocks by provider together with search and asset type, and clears all filters', async () => {
  const rows = [
    { mint: 'nvidia-xstocks', ticker: 'NVDAX', issuer: 'xStocks', assetType: 'stock' },
    { mint: 'nvidia-ondo', ticker: 'NVDAON', issuer: 'Ondo Finance', assetType: 'stock' },
    { mint: 'qqq-ondo', ticker: 'QQQON', issuer: 'Ondo Finance', assetType: 'etf' },
    { mint: 'spy-ondo', ticker: 'SPYON', issuer: 'Ondo Finance', assetType: 'etf' },
    { mint: 'nvidia-securitize', ticker: 'NVDA', issuer: 'Securitize', assetType: 'stock' },
    { mint: 'qqq-backpack', ticker: 'QQQ', issuer: 'Backpack Securities', assetType: 'etf' },
  ].map(row => ({ ...row, name: row.ticker, priceUsd: 120, change24h: 1.2, volume24hUsd: 25 }));
  const savedFetch = global.fetch;
  jest.mocked(seekerAvailable).mockResolvedValue(false);
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ stocks: rows, source: 'CoinGecko' }) });
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    const visible = () => root.findByType(FlatList).props.data as Stock[];
    const search = () => root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === 'Search stocks')!;
    async function choose(label: string) {
      await ReactTestRenderer.act(async () => { press(root, 'Filter by provider')(); });
      await closePopup(root, label);
    }

    expect(visible()).toHaveLength(rows.length);
    for (const issuer of ['xStocks', 'Ondo Finance', 'Securitize', 'Backpack Securities']) {
      await choose(issuer);
      expect(visible().map(row => row.mint)).toEqual(rows.filter(row => row.issuer === issuer).map(row => row.mint));
    }
    await choose('All providers');
    expect(visible()).toHaveLength(rows.length);

    await choose('Ondo Finance');
    await ReactTestRenderer.act(async () => { tab(root, 'ETFs only').props.onPress(); });
    expect(visible().map(row => row.mint)).toEqual(['qqq-ondo', 'spy-ondo']);
    await ReactTestRenderer.act(async () => { search().props.onChangeText('qqq'); });
    expect(visible().map(row => row.mint)).toEqual(['qqq-ondo']);

    await choose('Securitize');
    expect(visible()).toHaveLength(0);
    await ReactTestRenderer.act(async () => { action(root, 'Reset filters')(); });
    expect(visible()).toHaveLength(rows.length);
    expect(search().props.value).toBe('');
    expect(tab(root, 'All asset types').props.accessibilityState.selected).toBe(true);
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    global.fetch = savedFetch;
  }
});

test('keeps market data and legal links available without a compatible Android wallet', async () => {
  jest.mocked(seekerAvailable).mockResolvedValue(false);
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const savedFetch = global.fetch;
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ stocks: [], source: 'CoinGecko' }) });
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    expect(root.findAllByType(SeekerConnectButton)).toHaveLength(0);
    expect(root.findAllByType(Action).some(node => node.props.label === 'Connect wallet')).toBe(false);
    expect(root.findAllByType(TextInput).some(node => node.props.accessibilityLabel === 'Search stocks')).toBe(true);
    await ReactTestRenderer.act(async () => { tab(root, 'Wallet').props.onPress(); });
    expect(root.findAllByType(SeekerConnectButton)).toHaveLength(0);
    for (const [label, url] of [
      ['Privacy Policy', 'https://tabstocks.app/privacy/'],
      ['Terms of Use', 'https://tabstocks.app/terms/'],
    ]) {
      const link = root.findAll(node => node.props.accessibilityRole === 'link' &&
        node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];
      if (!link) throw new Error('Missing legal link: ' + label);
      await ReactTestRenderer.act(async () => { link.props.onPress(); });
      expect(openURL).toHaveBeenLastCalledWith(url);
    }
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    openURL.mockRestore();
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
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<App />); });
    const root = app!.root;
    await ReactTestRenderer.act(async () => { press(root, 'NVDAx, NVIDIA xStock')(); });
    const marketChart = root.findByType(MarketChart);
    expect(root.findAllByType(Modal)).toHaveLength(0);
    expect(root.findAllByType(Action).some(node => node.props.label === 'Set price alert')).toBe(false);

    await ReactTestRenderer.act(async () => { press(root, 'Set price alert')(); });
    const popup = root.findByType(Modal);
    const threshold = popup.findByType(TextInput);
    expect(threshold.props.accessibilityLabel).toBe('Price threshold in USD');
    expect(popup.findAllByType(Action).find(node => node.props.label === 'Create alert')?.props.disabled).toBe(true);
    expect(list).toHaveBeenCalledWith(guestToken);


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
    await closePopup(root, 'Close price alert');
    expect(root.findByType(MarketChart)).toBe(marketChart);
    expect(create).toHaveBeenCalledTimes(2);
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    for (const mock of [announce, markets, chart, list, create]) mock.mockRestore();
    platform.restore();
  }
});
