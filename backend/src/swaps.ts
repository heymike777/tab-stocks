import { getTransactionDecoder } from '@solana/kit';
import { z } from 'zod';
import { HttpError } from './services.js';
import { hash, walletAddress } from './wallet.js';

export const orderSchema = z.object({
  inputMint: walletAddress, outputMint: walletAddress,
  amount: z.string().regex(/^[1-9][0-9]{0,19}$/).refine(value => BigInt(value) <= 18446744073709551615n),
});

export function messageHash(base64: string) {
  try {
    return hash(Buffer.from(getTransactionDecoder().decode(Buffer.from(base64, 'base64')).messageBytes));
  } catch { throw new HttpError(400, 'Invalid Solana transaction'); }
}

export async function swapRequest(path: 'order' | 'execute', values: Record<string, string>) {
  const url = new URL('https://api.jup.ag/swap/v2/' + path);
  const headers: Record<string, string> = {};
  const key = process.env.JUPITER_API_KEY;
  if (key) headers['x-api-key'] = key;
  if (path === 'order') {
    // Keep quotes signable by the Seeker Wallet SDK's v0 transaction path.
    url.search = new URLSearchParams({ ...values, maxSupportedTransactionVersion: '0' }).toString();
  }
  else headers['content-type'] = 'application/json';
  const response = await fetch(url, {
    method: path === 'order' ? 'GET' : 'POST', headers,
    body: path === 'execute' ? JSON.stringify(values) : undefined,
    signal: AbortSignal.timeout(path === 'order' ? 10000 : 25000),
  });
  if (!response.ok) throw new HttpError(response.status === 429 ? 429 : 502, 'Jupiter swap service unavailable');
  return z.looseObject({
    transaction: z.string().nullable().optional(), requestId: z.string().optional(), status: z.string().optional(),
  }).parse(await response.json());
}
