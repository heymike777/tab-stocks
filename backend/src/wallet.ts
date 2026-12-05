import { createHash, createPublicKey, randomUUID, verify } from 'node:crypto';
import bs58 from 'bs58';
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import { z } from 'zod';
import { database, HttpError } from './services.js';

export const walletAddress = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/).refine(
  value => {
    try { return bs58.decode(value).length === 32; } catch { return false; }
  },
  'Invalid Solana address',
);
export const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('base64url');

function secret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new HttpError(503, 'Wallet sessions unavailable');
  return Buffer.from(secret);
}

export function issueToken(audience: string, subject: string, claims: Record<string, unknown>, expiry: string) {
  return new SignJWT(claims).setProtectedHeader({ alg: 'HS256' }).setIssuer('tabstocks-api')
    .setAudience(audience).setSubject(subject).setIssuedAt().setExpirationTime(expiry).sign(secret());
}

export async function readToken(audience: string, token: string): Promise<JWTPayload & { sub: string }> {
  const key = secret();
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['HS256'], issuer: 'tabstocks-api', audience,
    });
    const sub = walletAddress.parse(payload.sub);
    return { ...payload, sub };
  } catch {
    throw new HttpError(401, 'Invalid or expired wallet authorization');
  }
}

export async function session(authorization?: string) {
  if (!authorization?.startsWith('Bearer ')) throw new HttpError(401, 'Wallet authorization required');
  return (await readToken('session', authorization.slice(7))).sub;
}

export async function challenge(wallet: string) {
  const nonce = randomUUID();
  const issued = new Date();
  const expires = new Date(issued.getTime() + 300000);
  const message = 'TabStocks wants you to sign in.\nDomain: tabstocks.app\nWallet: ' + wallet +
    '\nNonce: ' + nonce + '\nIssued: ' + issued.toISOString() + '\nExpires: ' + expires.toISOString() +
    '\nThis only authorizes access to your TabStocks account. It does not move funds.';
  return { nonce, message, challenge: await issueToken('challenge', wallet, { nonce, message }, '5m') };
}

export async function verifyChallenge(challengeToken: string, signatureText: string) {
  const token = await readToken('challenge', challengeToken);
  if (typeof token.message !== 'string' || typeof token.nonce !== 'string' || typeof token.exp !== 'number') {
    throw new HttpError(401, 'Invalid wallet challenge');
  }
  const signature = Buffer.from(signatureText, 'base64');
  const key = createPublicKey({ format: 'der', type: 'spki',
    key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(bs58.decode(token.sub))]),
  });
  if (signature.length !== 64 || !verify(null, Buffer.from(token.message), key, signature)) {
    throw new HttpError(401, 'Wallet signature does not match');
  }
  try {
    await database().doc('usedChallenges/' + token.nonce).create({ expiresAt: token.exp * 1000 });
  } catch (error) {
    if ((error as { code?: number }).code === 6) throw new HttpError(409, 'Wallet challenge was already used');
    throw error;
  }
  return { wallet: token.sub, token: await issueToken('session', token.sub, {}, '24h') };
}
