import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify } from 'jose';
import { googleProject, HttpError } from './services.js';
import { hash, session } from './wallet.js';

const firebaseKeys = createRemoteJWKSet(new URL(
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
));

export async function alertOwner(authorization?: string) {
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
  try {
    const header = decodeProtectedHeader(token);
    if (header.alg !== 'RS256') return session(authorization);
    if (!header.kid) throw new HttpError(401, 'Invalid guest alert authorization');
    const { payload } = await jwtVerify(token, firebaseKeys, {
      algorithms: ['RS256'],
      issuer: 'https://securetoken.google.com/' + googleProject,
      audience: googleProject,
      requiredClaims: ['sub', 'iat', 'exp', 'auth_time'],
    });
    const now = Math.floor(Date.now() / 1000);
    const firebase = payload.firebase as { sign_in_provider?: unknown } | undefined;
    if (!payload.sub || payload.sub.length > 128 || payload.aud !== googleProject ||
      typeof payload.iat !== 'number' || payload.iat > now ||
      typeof payload.auth_time !== 'number' || payload.auth_time > now ||
      firebase?.sign_in_provider !== 'anonymous') {
      throw new HttpError(401, 'Invalid guest alert authorization');
    }
    // Keep the existing alerts/devices owner index while reserving a namespace
    // that the Solana wallet session validator cannot accept.
    return 'guest:' + hash(payload.sub);
  } catch {
    throw new HttpError(401, 'Invalid or expired alert authorization');
  }
}
