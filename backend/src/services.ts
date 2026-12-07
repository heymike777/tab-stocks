import { Firestore } from '@google-cloud/firestore';
import { getCache } from '@vercel/functions';
import { getVercelOidcToken } from '@vercel/functions/oidc';
import { GoogleAuth, IdentityPoolClient } from 'google-auth-library';

export class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export const googleProject = process.env.GOOGLE_CLOUD_PROJECT || 'tabstocks';
const scopes = ['https://www.googleapis.com/auth/cloud-platform'];
const production = process.env.VERCEL_ENV === 'production';
let googleAuth: GoogleAuth | undefined;
let firestore: Firestore | undefined;

function auth() {
  if (googleAuth) return googleAuth;
  const audience = process.env.GOOGLE_WIF_AUDIENCE;
  const account = process.env.GOOGLE_SERVICE_ACCOUNT;
  if (production && (!audience || !account)) throw new HttpError(503, 'Firestore credentials unavailable');
  if (audience && account) {
    const identity = new IdentityPoolClient({
      audience,
      subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
      token_url: 'https://sts.googleapis.com/v1/token',
      service_account_impersonation_url:
        'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/' + account + ':generateAccessToken',
      subjectTokenSupplier: { getSubjectToken: () => getVercelOidcToken() },
      scopes,
    });
    googleAuth = new GoogleAuth({ authClient: identity, scopes, projectId: googleProject });
  } else {
    googleAuth = new GoogleAuth({ scopes, projectId: googleProject });
  }
  return googleAuth;
}

export function database() {
  if (!firestore) firestore = new Firestore({
    projectId: googleProject, preferRest: true, auth: auth(),
  });
  return firestore;
}

export async function sendPush(token: string, title: string, body: string, data: Record<string, string>) {
  const client = await auth().getClient();
  const result = await client.request({
    url: 'https://fcm.googleapis.com/v1/projects/' + googleProject + '/messages:send',
    method: 'POST',
    data: { message: { token, data, notification: { title, body },
      android: { priority: 'high', notification: { channel_id: 'alerts_high', tag: data.alertId } },
      apns: {
        headers: { 'apns-push-type': 'alert', 'apns-priority': '10' },
        payload: { aps: { sound: 'default' } },
      },
    } },
    validateStatus: () => true,
    timeout: 8000,
  });
  if (result.status >= 200 && result.status < 300) return 'sent';
  const info = result.data as { error?: { details?: { errorCode?: string }[] } };
  if (info.error?.details?.some(item => item.errorCode === 'UNREGISTERED')) return 'unregistered';
  throw new HttpError(502, 'FCM delivery unavailable');
}

type CacheEntry<T> = { value: T; fetchedAt: number; freshUntil: number; expiresAt: number };
const localCache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<CacheEntry<unknown>>>();
const shared = process.env.VERCEL ? getCache({ namespace: 'tabstocks-market-v1' }) : undefined;

export async function cached<T>(key: string, freshSeconds: number, staleSeconds: number, loader: () => Promise<T>) {
  const previous = (shared ? await shared.get(key) : localCache.get(key)) as CacheEntry<T> | undefined;
  if (previous && previous.freshUntil > Date.now()) return { ...previous, stale: false };
  let pending = inFlight.get(key);
  if (!pending) {
    pending = (async () => {
      const value = await loader();
      const fetchedAt = Date.now();
      const entry = {
        value, fetchedAt, freshUntil: fetchedAt + freshSeconds * 1000,
        expiresAt: fetchedAt + (freshSeconds + staleSeconds) * 1000,
      };
      if (shared) await shared.set(key, entry, { ttl: freshSeconds + staleSeconds });
      else localCache.set(key, entry);
      return entry;
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  try { return { ...await pending as CacheEntry<T>, stale: false }; }
  catch (error) {
    if (previous && previous.expiresAt > Date.now()) return { ...previous, stale: true };
    throw error;
  }
}

export const analyst = process.env.COINGECKO_PLAN === 'analyst' && Boolean(process.env.COINGECKO_API_KEY);
let localDay = '';
let localCalls = 0;

export async function reserveMarketCalls(count: number) {
  const date = new Date().toISOString().slice(0, 10);
  const cap = analyst ? 15000 : 280;
  if (!production) {
    if (localDay !== date) { localCalls = 0; localDay = date; }
    if (localCalls + count > cap) throw new HttpError(429, 'Market data budget reached');
    localCalls += count;
    return;
  }
  const db = database();
  const ref = db.doc('marketBudgets/' + date);
  await db.runTransaction(async tx => {
    const used = Number((await tx.get(ref)).get('calls') ?? 0);
    if (used + count > cap) throw new HttpError(429, 'Market data budget reached');
    tx.set(ref, { calls: used + count });
  });
}
