const baseUrl = 'https://api.tabstocks.app';
export const usdcMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const solMint = 'So11111111111111111111111111111111111111112';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

type RequestConfig = {
  method?: string; token?: string; body?: object; timeout?: number; retryTransport?: boolean; signal?: AbortSignal;
};

async function request<T>(path: string, config: RequestConfig = {}): Promise<T> {
  try {
    return await fetchJson<T>(path, config);
  } catch (error) {
    const retry = config.retryTransport ?? !config.method;
    if (!retry || config.signal?.aborted || !(error instanceof ApiError) || error.status !== 0) throw error;
    // The Android process can lose its pooled connection when the wallet closes.
    await new Promise<void>(resolve => setTimeout(resolve, 600));
    return fetchJson<T>(path, config);
  }
}

async function fetchJson<T>(path: string, config: RequestConfig): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (config.signal?.aborted) throw new ApiError(0, 'Request canceled.');
  config.signal?.addEventListener('abort', abort);
  const timer = setTimeout(() => controller.abort(), config.timeout ?? 15000);
  try {
    const response = await fetch(baseUrl + path, {
      method: config.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(config.body && { 'Content-Type': 'application/json' }),
        ...(config.token && { Authorization: 'Bearer ' + config.token }),
      },
      body: config.body ? JSON.stringify(config.body) : undefined,
      signal: controller.signal,
    });
    if (response.status === 204) return undefined as T;
    const result = await response.json().catch(() => undefined);
    if (!response.ok) {
      const message = typeof result?.error === 'string' ? result.error : 'The API is temporarily unavailable.';
      throw new ApiError(response.status, message);
    }
    if (result === undefined) throw new ApiError(502, 'The API returned an invalid response.');
    return result as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (config.signal?.aborted) throw new ApiError(0, 'Request canceled.');
    if (controller.signal.aborted) throw new ApiError(0, 'The request timed out.');
    throw new ApiError(0, 'Could not reach TabStocks. Check your connection.');
  } finally {
    clearTimeout(timer);
    config.signal?.removeEventListener('abort', abort);
  }
}

export type Stock = {
  mint: string;
  ticker: string;
  name: string;
  issuer: string | null;
  assetType: string;
  image?: string | null;
  priceUsd: number | null;
  change24h: number | null;
  volume24hUsd: number | null;
  trend7d?: number[] | null;
};

export type MarketSnapshot = {
  source: string;
  fetchedAt: string;
  stale: boolean;
  stocks: Stock[];
};

export type Candle = [time: number, open: number, high: number, low: number, close: number, volume: number];
export const intervals = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;
export type Interval = typeof intervals[number];
export type Chart = { source: string; stale: boolean; fetchedAt: string; candles: Candle[] };

export type AlertInput = { mint: string; direction: 'above' | 'below'; threshold: number };
export type PriceAlert = AlertInput & { id: string; triggeredAt?: number };

export type SwapOrder = {
  inputMint?: string;
  outputMint?: string;
  taker?: string;
  transaction?: string | null;
  orderToken?: string;
  inAmount?: string;
  outAmount?: string;
  otherAmountThreshold?: string;
  swapMode?: string;
  expireAt?: string;
  slippageBps?: number;
  priceImpactPct?: string;
  signatureFeeLamports?: number;
  signatureFeePayer?: string | null;
  prioritizationFeeLamports?: number;
  prioritizationFeePayer?: string | null;
  rentFeeLamports?: number;
  rentFeePayer?: string | null;
  error?: string;
  errorMessage?: string;
};

type SwapResult = { status?: string; code?: number; signature?: string; error?: string };

const stockPath = (mint: string) => '/v1/stocks/' + encodeURIComponent(mint);
export const api = {
  markets: () => request<MarketSnapshot>('/v1/stocks'),
  chart: (mint: string, interval: Interval) => request<Chart>(stockPath(mint) + '/chart?interval=' + interval),
  metadata: (mint: string, signal?: AbortSignal) =>
    request<{ mint: string; decimals: number }>(stockPath(mint), { signal }),
  challenge: (wallet: string) => request<{ challenge: string; message: string }>(
    '/v1/auth/challenge', { method: 'POST', body: { wallet }, retryTransport: true },
  ),
  verify: (challenge: string, signature: string) => request<{ token: string; wallet: string }>(
    '/v1/auth/verify', { method: 'POST', body: { challenge, signature }, retryTransport: true },
  ),
  watchlist: (token: string) => request<{ mints: string[] }>('/v1/watchlist', { token }),
  saveWatchlist: (token: string, mints: string[]) => request<{ mints: string[] }>(
    '/v1/watchlist', { method: 'PUT', token, body: { mints } },
  ),
  alerts: (token: string) => request<{ alerts: PriceAlert[] }>('/v1/alerts', { token }),
  createAlert: (token: string, body: AlertInput) => request<PriceAlert>(
    '/v1/alerts', { method: 'POST', token, body },
  ),
  deleteAlert: (token: string, id: string) => request<void>(
    '/v1/alerts/' + encodeURIComponent(id), { method: 'DELETE', token },
  ),
  device: (token: string, device: string, method: 'PUT' | 'DELETE') => request<void>(
    '/v1/devices', { method, token, body: { token: device } },
  ),
  order: (token: string, body: { inputMint: string; outputMint: string; amount: string }, signal?: AbortSignal) =>
    request<SwapOrder>('/v1/swap/order', { method: 'POST', body, token, signal }),
  execute: (token: string, orderToken: string, signedTransaction: string) =>
    request<SwapResult>('/v1/swap/execute', {
      method: 'POST', token, body: { orderToken, signedTransaction }, timeout: 35000,
    }),
};
