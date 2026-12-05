import { z } from 'zod';
import { analyst, cached, HttpError, reserveMarketCalls } from './services.js';

export const mint = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
const token = z.object({
  id: z.string(), symbol: z.string(), name: z.string(),
  platforms: z.record(z.string(), z.string().nullable()),
  issuer_details: z.object({ id: z.string(), name: z.string() }).nullable().optional(),
});
const assetImage = z.union([
  z.string(),
  z.object({ large: z.string().nullish(), small: z.string().nullish(), thumb: z.string().nullish() })
    .transform(image => image.large ?? image.small ?? image.thumb ?? null),
]).nullish();
const asset = z.object({
  id: z.string(), symbol: z.string(), name: z.string(), asset_type: z.string(),
  image: assetImage, tokens: z.array(token).optional(),
});
const rwaIds = ['nvidia', 'tesla', 'apple', 'microsoft', 'alphabet-class-a', 'amazon',
  'spdr-s-p-500-etf-trust', 'invesco-qqq-etf'];
const starterCatalog = [
  ['nvidia', 'nvidia-xstock', 'NVDAx', 'NVIDIA xStock', 'stock', 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh'],
  ['tesla', 'tesla-xstock', 'TSLAx', 'Tesla xStock', 'stock', 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB'],
  ['microsoft', 'microsoft-xstock', 'MSFTx', 'Microsoft xStock', 'stock', 'XspzcW1PRtgf6Wj92HCiZdjzKCyFekVD8P5Ueh3dRMX'],
  ['alphabet-class-a', 'alphabet-xstock', 'GOOGLx', 'Alphabet xStock', 'stock', 'XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN'],
  ['spdr-s-p-500-etf-trust', 'sp500-xstock', 'SPYx', 'SP500 xStock', 'etf', 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W'],
  ['invesco-qqq-etf', 'nasdaq-xstock', 'QQQx', 'Nasdaq xStock', 'etf', 'Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ'],
].map(([assetId, coinId, ticker, name, assetType, mint]) => ({
  assetId, coinId, ticker, name, assetType, mint, issuer: 'xStocks' as string | null, image: null as string | null,
}));
const marketKey = process.env.COINGECKO_API_KEY;
const source = marketKey ? 'CoinGecko' : 'CoinGecko / GeckoTerminal';
// Vercel Runtime Cache persists across deployments. Keep anonymous data away
// from authenticated catalogs, pool selection, and charts.
const cachePrefix = marketKey ? `coingecko-${analyst ? 'pro' : 'demo'}:` : '';

async function coingecko(path: string, query: Record<string, string> = {}, onchain = false) {
  const base = onchain && !marketKey ? 'https://api.geckoterminal.com/api/v2' :
    analyst ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
  const headers: Record<string, string> = {};
  if (marketKey) headers[analyst ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = marketKey;
  const url = new URL(base + (onchain && marketKey ? '/onchain' : '') + path);
  url.search = new URLSearchParams(query).toString();
  const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(7000) });
  if (!response.ok) throw new HttpError(response.status === 429 ? 429 : 502, 'CoinGecko data unavailable');
  return response.json();
}

export function catalog() {
  return cached(cachePrefix + 'catalog', 21600, 86400, async () => {
    if (!marketKey) return starterCatalog;
    await reserveMarketCalls(rwaIds.length);
    const rows = await Promise.allSettled(rwaIds.map(async id => {
      const entry = asset.parse(await coingecko('/rwas/' + id, { tokens: 'true' }));
      return (entry.tokens ?? []).flatMap(item => {
        const address = mint.safeParse(item.platforms.solana);
        if (!address.success) return [];
        return [{ mint: address.data, coinId: item.id, ticker: item.symbol.toUpperCase(),
          name: item.name, issuer: item.issuer_details?.name ?? null, assetId: entry.id,
          assetType: entry.asset_type, image: entry.image ?? null }];
      });
    }));
    const stocks = rows.flatMap(row => row.status === 'fulfilled' ? row.value : []);
    return [...new Map([...starterCatalog, ...stocks].map(item => [item.mint, item])).values()];
  });
}

export async function stock(address: string) {
  const match = (await catalog()).value.find(item => item.mint === address);
  if (!match) throw new HttpError(404, 'Unknown tokenized stock');
  return match;
}

const tokenMetadata = z.object({ data: z.object({ attributes: z.object({
  address: mint, decimals: z.number().int().min(0).max(255),
}) }) });

export async function stockDecimals(address: string) {
  await stock(address);
  const { value } = await cached(cachePrefix + 'decimals:' + address, 86400, 604800, async () => {
    await reserveMarketCalls(1);
    const { data } = tokenMetadata.parse(await coingecko('/networks/solana/tokens/' + address, {}, true));
    if (data.attributes.address !== address) throw new HttpError(502, 'Token metadata does not match');
    return data.attributes.decimals;
  });
  return value;
}

const marketRow = z.object({
  id: z.string(), image: z.string().nullable().optional(), current_price: z.number().nullable(),
  total_volume: z.number().nullable().optional(), price_change_percentage_24h: z.number().nullable().optional(),
  last_updated: z.string().nullable().optional(),
  sparkline_in_7d: z.object({ price: z.array(z.number().nullable()).transform(sampleTrend) }).nullish(),
});
const priceMap = z.record(z.string(), z.union([z.string(), z.number()]).nullable());
const tokenPrices = z.object({ data: z.object({ attributes: z.object({
  token_prices: priceMap, h24_volume_usd: priceMap.optional(), h24_price_change_percentage: priceMap.optional(),
  last_trade_timestamp: priceMap.optional(),
}) }) });

function finite(value: string | number | null | undefined) {
  return value == null || !Number.isFinite(Number(value)) ? null : Number(value);
}

function sampleTrend(values: (number | null)[]) {
  const prices = values.filter((value): value is number => value !== null);
  const maxPoints = 32;
  if (prices.length <= maxPoints) return prices;
  return Array.from({ length: maxPoints }, (_, i) =>
    prices[Math.round(i * (prices.length - 1) / (maxPoints - 1))],
  );
}

export async function markets() {
  const { value: tokens, stale: catalogStale } = await catalog();
  const prices = await cached(cachePrefix + (marketKey ? 'prices:with-trends' : 'prices:onchain'), analyst ? 25 : 600, 1800, async () => {
    await reserveMarketCalls(1);
    if (marketKey) return z.array(marketRow).parse(await coingecko('/coins/markets', {
      vs_currency: 'usd', ids: [...new Set(tokens.map(item => item.coinId))].join(','), sparkline: 'true',
    }));
    const addresses = tokens.map(item => item.mint).join(',');
    const data = tokenPrices.parse(await coingecko('/simple/networks/solana/token_price/' + addresses,
      { include_24hr_vol: 'true', include_24hr_price_change: 'true' }, true)).data.attributes;
    return tokens.map(item => {
      const lastTrade = finite(data.last_trade_timestamp?.[item.mint]);
      return {
        id: item.coinId, current_price: finite(data.token_prices[item.mint]), image: null,
        total_volume: finite(data.h24_volume_usd?.[item.mint]),
        price_change_percentage_24h: finite(data.h24_price_change_percentage?.[item.mint]),
        last_updated: lastTrade && lastTrade > 0 ? new Date(lastTrade * 1000).toISOString() : null,
        sparkline_in_7d: null,
      };
    });
  });
  const byId = new Map(prices.value.map(item => [item.id, item]));
  return {
    source,
    fetchedAt: new Date(prices.fetchedAt).toISOString(), stale: catalogStale || prices.stale,
    stocks: tokens.map(item => {
      const price = byId.get(item.coinId);
      return { ...item, image: price?.image ?? item.image, priceUsd: price?.current_price ?? null,
        change24h: price?.price_change_percentage_24h ?? null, volume24hUsd: price?.total_volume ?? null,
        priceUpdatedAt: price?.last_updated ?? null, trend7d: price?.sparkline_in_7d?.price ?? null };
    }),
  };
}

const relationships = z.object({
  base_token: z.object({ data: z.object({ id: z.string() }) }),
  quote_token: z.object({ data: z.object({ id: z.string() }) }),
});
const pools = z.object({ data: z.array(z.object({
  attributes: z.object({ address: mint, reserve_in_usd: z.string().nullable().optional() }),
  relationships,
})) });
const number = z.number();
const ohlcv = z.object({ data: z.object({ attributes: z.object({
  ohlcv_list: z.array(z.tuple([number, number, number, number, number, number])),
}) }) });
export const intervals = {
  '1m': ['minute', '1'], '5m': ['minute', '5'], '15m': ['minute', '15'],
  '1h': ['hour', '1'], '4h': ['hour', '4'], '1d': ['day', '1'],
} as const;

export async function candles(address: string, interval: keyof typeof intervals) {
  await stock(address);
  const pool = await cached(cachePrefix + 'pool:' + address, 21600, 86400, async () => {
    await reserveMarketCalls(1);
    const response = pools.parse(await coingecko('/networks/solana/tokens/' + address + '/pools', {}, true));
    const expected = 'solana_' + address;
    const match = response.data.filter(item =>
      item.relationships.base_token.data.id === expected || item.relationships.quote_token.data.id === expected,
    ).sort((a, b) => Number(b.attributes.reserve_in_usd ?? 0) - Number(a.attributes.reserve_in_usd ?? 0))[0];
    if (!match) throw new HttpError(404, 'No Solana trading pool for this stock');
    return { address: match.attributes.address, token: match.relationships.base_token.data.id === expected ? 'base' : 'quote' };
  });
  const [unit, aggregate] = intervals[interval];
  const candleCache = await cached(cachePrefix + 'candles:' + pool.value.address + ':' + pool.value.token + ':' + interval,
    analyst ? 60 : 600, 3600, async () => {
      await reserveMarketCalls(1);
      const body = ohlcv.parse(await coingecko('/networks/solana/pools/' + pool.value.address + '/ohlcv/' + unit,
        { aggregate, limit: '100', currency: 'usd', token: pool.value.token }, true));
      return body.data.attributes.ohlcv_list.sort((a, b) => a[0] - b[0]);
    });
  return {
    source, pool: pool.value.address, mint: address, interval,
    fetchedAt: new Date(candleCache.fetchedAt).toISOString(), stale: pool.stale || candleCache.stale,
    candles: candleCache.value,
  };
}
