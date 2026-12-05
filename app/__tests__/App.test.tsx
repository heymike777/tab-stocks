import React from 'react';
import ReactTestRenderer, { type ReactTestInstance } from 'react-test-renderer';
import { FlatList, Linking, Platform, TextInput } from 'react-native';
import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native';
import App from '../App';
import { Action } from '../interface';
import { connectWallet, seekerAvailable, signWalletMessage, signWalletTransaction, type WalletSession } from '../wallet';

jest.mock('../Notifications', () => ({ Notifications: () => null }));
jest.mock('@solana-mobile/seeker-connect-react-native', () => ({
  SeekerConnectButton: 'SeekerConnectButton',
}));
jest.mock('../wallet', () => ({
  seekerAvailable: jest.fn(),
  connectWallet: jest.fn(),
  signWalletMessage: jest.fn(),
  signWalletTransaction: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View };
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

test('signs in with Seeker, saves a stock and submits only the reviewed Jupiter swap', async () => {
  jest.mocked(seekerAvailable).mockResolvedValue(true);
  jest.mocked(connectWallet).mockResolvedValue(session);
  jest.mocked(signWalletMessage).mockResolvedValue('detached-signature');
  jest.mocked(signWalletTransaction).mockResolvedValue('signed-transaction');
  const calls = jest.fn(async (_url: string, _options: RequestInit) => ({ ok: true, status: 200, json: async () => ({}) }));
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
    } else if (path === '/v1/stocks/' + mint + '/chart?interval=1h') {
      response = { source: 'CoinGecko', candles: [[1730000000, 119, 121, 118, 120, 25]] };
    } else if (path === '/v1/stocks/' + mint) {
      response = { mint, decimals: 8 };
    } else if (path === '/v1/swap/order') {
      response = {
        transaction: 'unsigned-transaction', orderToken: 'reviewed-order', inputMint: usdc,
        outputMint: mint, taker: wallet, inAmount: '10500000', outAmount: '10000000',
        otherAmountThreshold: '9900000', swapMode: 'ExactIn',
      };
    } else if (path === '/v1/swap/execute') {
      response = { status: 'Success' };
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
    await ReactTestRenderer.act(async () => { action(root, 'Save to watchlist')(); });
    expect(calls).toHaveBeenCalledWith(base + '/v1/watchlist', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ mints: [mint] }),
      headers: expect.objectContaining({ Authorization: 'Bearer api-session' }),
    }));
    expect(action(root, 'Remove from watchlist')).toBeDefined();
    const amount = root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === 'Amount in USDC');
    await ReactTestRenderer.act(async () => { amount!.props.onChangeText('10.5'); });
    await ReactTestRenderer.act(async () => { action(root, 'Get quote')(); });
    expect(calls).toHaveBeenCalledWith(base + '/v1/swap/order', expect.objectContaining({
      body: JSON.stringify({ inputMint: usdc, outputMint: mint, amount: '10500000' }),
    }));
    expect(signWalletTransaction).not.toHaveBeenCalled();
    expect(calls).not.toHaveBeenCalledWith(base + '/v1/swap/execute', expect.anything());
    await ReactTestRenderer.act(async () => { action(root, 'Sign and submit swap')(); });
    expect(signWalletTransaction).toHaveBeenCalledWith(session, 'unsigned-transaction');
    expect(calls).toHaveBeenCalledWith(base + '/v1/swap/execute', expect.objectContaining({
      body: JSON.stringify({ orderToken: 'reviewed-order', signedTransaction: 'signed-transaction' }),
      headers: expect.objectContaining({ Authorization: 'Bearer api-session' }),
    }));
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    platform.restore();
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
