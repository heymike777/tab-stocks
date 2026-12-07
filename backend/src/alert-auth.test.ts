import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { alertOwner } from './alert-auth.js';
import { googleProject } from './services.js';
import { hash, issueToken, session } from './wallet.js';

test('only valid anonymous Firebase credentials can access a distinct guest alert owner', async t => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const key = await exportJWK(publicKey);
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    keys: [{ ...key, kid: 'firebase-test-key', alg: 'RS256', use: 'sig' }],
  }));
  const guestId = 'guest-test-user';
  const signGuest = (provider: string, audience = googleProject, expiry = '1h') => new SignJWT({
    firebase: { sign_in_provider: provider }, auth_time: Math.floor(Date.now() / 1000),
  }).setProtectedHeader({ alg: 'RS256', kid: 'firebase-test-key' })
    .setIssuer('https://securetoken.google.com/' + googleProject)
    .setAudience(audience).setSubject(guestId).setIssuedAt().setExpirationTime(expiry).sign(privateKey);

  const previous = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-secret-for-alert-auth-0000000000';
  try {
    const bearer = 'Bearer ' + await signGuest('anonymous');
    assert.equal(await alertOwner(bearer), 'guest:' + hash(guestId));
    await assert.rejects(session(bearer), { status: 401 });
    await assert.rejects(alertOwner('Bearer ' + await signGuest('password')), { status: 401 });
    await assert.rejects(alertOwner('Bearer ' + await signGuest('anonymous', 'another-project')), { status: 401 });
    await assert.rejects(alertOwner('Bearer ' + await signGuest('anonymous', googleProject, '-1m')), { status: 401 });

    const wallet = '11111111111111111111111111111111';
    const walletBearer = 'Bearer ' + await issueToken('session', wallet, {}, '1h');
    assert.equal(await alertOwner(walletBearer), wallet);
    await assert.rejects(alertOwner('Bearer ' + await issueToken('challenge', wallet, {}, '1h')), { status: 401 });
  } finally {
    if (previous === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previous;
  }
});
