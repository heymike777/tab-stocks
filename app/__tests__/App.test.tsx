import React from 'react';
import ReactTestRenderer, { type ReactTestInstance } from 'react-test-renderer';
import { Platform } from 'react-native';
import App from '../App';
import { Action } from '../interface';
import { connectWallet, signWalletMessage, type WalletSession } from '../wallet';

jest.mock('../Notifications', () => ({ Notifications: () => null }));
jest.mock('@solana-mobile/seeker-connect-react-native', () => ({
  SeekerConnectButton: 'SeekerConnectButton',
}));
jest.mock('../wallet', () => ({
  seekerAvailable: jest.fn().mockResolvedValue(false),
  connectWallet: jest.fn(),
  signWalletMessage: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View };
});

const mint = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh';
const wallet = '11111111111111111111111111111111';
const base = 'https://api.tabstocks.app';
const session = { kind: 'mwa', address: wallet } as WalletSession;
const challenge = { challenge: 'challenge-id', message: 'exact server-issued text' };

function action(root: ReactTestInstance, label: string) {
  const candidate = root.findAllByType(Action).find(node => node.props.label === label);
  if (!candidate) throw new Error('Missing button: ' + label);
  return candidate.props.onPress as () => void;
}

test('loads the catalog and chart, signs the challenge and saves the selected stock', async () => {
  jest.mocked(connectWallet).mockResolvedValue(session);
  jest.mocked(signWalletMessage).mockResolvedValue({ session, signature: 'detached-signature' });
  const calls = jest.fn(async (_url: string, _options: RequestInit) => ({ ok: true, status: 200, json: async () => ({}) }));
  calls.mockImplementation(async (url, options) => {
    const path = url.slice(base.length);
    let response: object;
    if (path === '/v1/stocks') {
      response = { source: 'CoinGecko', stale: false, stocks: [
        { mint, ticker: 'NVDAx', name: 'NVIDIA xStock', priceUsd: 120, change24h: 1.2, volume24hUsd: 25 },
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
    await ReactTestRenderer.act(async () => { action(root, 'Connect wallet')(); });
    expect(signWalletMessage).toHaveBeenCalledWith(session, challenge.message);
    expect(calls).toHaveBeenCalledWith(base + '/v1/auth/verify', expect.objectContaining({
      body: JSON.stringify({ challenge: challenge.challenge, signature: 'detached-signature' }),
    }));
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
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    platform.restore();
    global.fetch = savedFetch;
  }
});
