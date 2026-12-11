import express from 'express';
import { FieldValue } from '@google-cloud/firestore';
import { z } from 'zod';
import { alertOwner } from './alert-auth.js';
import { analyst, database, HttpError, sendPush } from './services.js';
import { candles, intervals, markets, stock, stockDecimals } from './market.js';
import { challenge, hash, issueToken, readToken, session, verifyChallenge, walletAddress } from './wallet.js';
import { messageHash, orderSchema, swapRequest } from './swaps.js';
import { buildWalletSwap } from './swap-build.js';
import { solMint as sol, swapFeeBasisPoints, usdcMint as usdc } from './swap-fee.js';
import { timingSafeEqual } from 'node:crypto';

const app = express();
const buildOrderSchema = orderSchema.extend({ maxPlatformFeeBps: z.literal(swapFeeBasisPoints).optional() });
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
app.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

app.get('/healthz', (_req, res) => res.json({ ok: true, service: 'tabstocks-api' }));

app.get('/v1/stocks', async (_req, res) => {
  const result = await markets();
  if (!result.stale) res.set('Vercel-CDN-Cache-Control', 'public, s-maxage=' + (analyst ? 20 : 120));
  res.json(result);
});

app.get('/v1/stocks/:mint', async (req, res) => {
  const mint = walletAddress.parse(req.params.mint);
  const decimals = await stockDecimals(mint);
  res.set('Vercel-CDN-Cache-Control', 'public, s-maxage=86400');
  res.json({ mint, decimals });
});

app.get('/v1/stocks/:mint/chart', async (req, res) => {
  const address = walletAddress.parse(req.params.mint);
  const requested = typeof req.query.interval === 'string' ? req.query.interval : '1h';
  if (!Object.hasOwn(intervals, requested)) throw new HttpError(400, 'Unsupported candle interval');
  const result = await candles(address, requested as keyof typeof intervals);
  if (!result.stale) res.set('Vercel-CDN-Cache-Control', 'public, s-maxage=' + (analyst ? 45 : 300));
  res.json(result);
});

app.post('/v1/auth/challenge', async (req, res) => res.json(await challenge(walletAddress.parse(req.body?.wallet))));
app.post('/v1/auth/verify', async (req, res) => {
  const body = z.object({ challenge: z.string().max(4096), signature: z.string().max(128) }).parse(req.body);
  res.json(await verifyChallenge(body.challenge, body.signature));
});

app.get('/v1/watchlist', async (req, res) => {
  const wallet = await session(req.get('Authorization'));
  const state = await database().doc('watchlists/' + wallet).get();
  res.json({ mints: state.get('mints') ?? [] });
});
app.put('/v1/watchlist', async (req, res) => {
  const wallet = await session(req.get('Authorization'));
  const mints = [...new Set(z.array(walletAddress).max(30).parse(req.body?.mints))];
  await Promise.all(mints.map(stock));
  await database().doc('watchlists/' + wallet).set({ mints });
  res.json({ mints });
});
app.patch('/v1/watchlist', async (req, res) => {
  const wallet = await session(req.get('Authorization'));
  const { add, remove } = z.object({
    add: z.array(walletAddress).max(30), remove: z.array(walletAddress).max(30),
  }).parse(req.body);
  const additions = [...new Set(add)];
  await Promise.all(additions.map(stock));
  const removed = new Set(remove);
  const db = database();
  const ref = db.doc('watchlists/' + wallet);
  const mints = await db.runTransaction(async tx => {
    const previous: string[] = (await tx.get(ref)).get('mints') ?? [];
    const updated = [...new Set([...previous, ...additions])].filter(mint => !removed.has(mint));
    if (updated.length > 30) throw new HttpError(409, 'Watchlist is full');
    tx.set(ref, { mints: updated });
    return updated;
  });
  res.json({ mints });
});

const deviceToken = z.string().min(20).max(512).regex(/^[A-Za-z0-9_:=-]+$/);
app.put('/v1/devices', async (req, res) => {
  const owner = await alertOwner(req.get('Authorization'));
  const token = deviceToken.parse(req.body?.token);
  const devices = database().collection('devices');
  const ref = devices.doc(hash(token));
  await database().runTransaction(async tx => {
    const candidates = await tx.get(devices.where('wallet', '==', owner).limit(6));
    if (candidates.size >= 5 && !candidates.docs.some(item => item.id === ref.id)) {
      throw new HttpError(409, 'Device limit reached');
    }
    tx.set(ref, { token, wallet: owner, updatedAt: Date.now() });
  });
  res.sendStatus(204);
});

app.delete('/v1/devices', async (req, res) => {
  const owner = await alertOwner(req.get('Authorization'));
  const ref = database().doc('devices/' + hash(deviceToken.parse(req.body?.token)));
  await database().runTransaction(async tx => {
    if ((await tx.get(ref)).get('wallet') === owner) tx.delete(ref);
  });
  res.sendStatus(204);
});

const alertInput = z.object({ mint: walletAddress, direction: z.enum(['above', 'below']),
  threshold: z.number().positive().max(10000000) });
type Alert = z.infer<typeof alertInput> & { wallet: string; createdAt: number; nextCheckAt?: number; triggeredAt?: number };

app.get('/v1/alerts', async (req, res) => {
  const owner = await alertOwner(req.get('Authorization'));
  const snapshot = await database().collection('alerts').where('wallet', '==', owner).limit(20).get();
  res.json({ alerts: snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) });
});
app.post('/v1/alerts', async (req, res) => {
  const owner = await alertOwner(req.get('Authorization'));
  const input = alertInput.parse(req.body);
  await stock(input.mint);
  const db = database();
  const alerts = db.collection('alerts');
  const ref = alerts.doc();
  const now = Date.now();
  const alert: Alert = { ...input, wallet: owner, createdAt: now, nextCheckAt: now };
  await db.runTransaction(async tx => {
    if ((await tx.get(alerts.where('wallet', '==', owner).limit(10))).size >= 10) {
      throw new HttpError(409, 'Alert limit reached');
    }
    tx.create(ref, alert);
  });
  res.status(201).json({ id: ref.id, ...alert });
});
app.delete('/v1/alerts/:id', async (req, res) => {
  const owner = await alertOwner(req.get('Authorization'));
  const ref = database().doc('alerts/' + z.string().regex(/^[A-Za-z0-9]{20}$/).parse(req.params.id));
  await database().runTransaction(async tx => {
    if ((await tx.get(ref)).get('wallet') !== owner) throw new HttpError(404, 'Alert not found');
    tx.delete(ref);
  });
  res.sendStatus(204);
});

app.get('/internal/alerts', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  const given = req.get('Authorization') ?? '';
  if (!secret || !timingSafeEqual(Buffer.from(hash(given)), Buffer.from(hash('Bearer ' + secret)))) {
    throw new HttpError(401, 'Cron authorization required');
  }
  const db = database();
  const due = await db.collection('alerts').where('nextCheckAt', '<=', Date.now()).orderBy('nextCheckAt').limit(15).get();
  if (due.empty) { res.json({ checked: 0, sent: 0 }); return; }
  const live = await markets();
  const maxPriceAge = analyst ? 180000 : 900000;
  if (live.stale || Date.now() - Date.parse(live.fetchedAt) > maxPriceAge) {
    res.json({ checked: 0, sent: 0, reason: 'stale-prices' }); return;
  }
  let sent = 0;
  for (const doc of due.docs) {
    const now = Date.now();
    const alert = await db.runTransaction(async tx => {
      const current = (await tx.get(doc.ref)).data() as Alert | undefined;
      if (!current?.nextCheckAt || current.nextCheckAt > now) return null;
      tx.update(doc.ref, { nextCheckAt: now + 60000 });
      return current;
    });
    if (!alert) continue;
    const price = live.stocks.find(item => item.mint === alert.mint);
    if (price?.priceUsd == null || (price.priceUpdatedAt &&
      now - Date.parse(price.priceUpdatedAt) > maxPriceAge)) continue;
    const crossed = alert.direction === 'above' ? price.priceUsd >= alert.threshold : price.priceUsd <= alert.threshold;
    if (!crossed) continue;
    const devices = await db.collection('devices').where('wallet', '==', alert.wallet).limit(5).get();
    let delivered = false;
    for (const device of devices.docs) {
      try {
        const status = await sendPush(device.get('token'), price.ticker + ' price alert',
          price.ticker + ' reached $' + price.priceUsd.toFixed(2), { alertId: doc.id, assetMint: alert.mint });
        if (status === 'sent') { sent++; delivered = true; }
        else await device.ref.delete();
      } catch {
        // Keep the alert active when delivery is temporarily unavailable.
      }
    }
    if (delivered) {
      await db.runTransaction(async tx => {
        if ((await tx.get(doc.ref)).exists) tx.update(doc.ref, {
          triggeredAt: now, nextCheckAt: FieldValue.delete(),
        });
      });
    }
  }
  res.json({ checked: due.size, sent });
});

async function validateSwap(body: z.infer<typeof orderSchema>) {
  if (body.inputMint === body.outputMint) throw new HttpError(400, 'Choose two different tokens');
  const instruments = [body.inputMint, body.outputMint].filter(mint => mint !== usdc && mint !== sol);
  if (instruments.length !== 1) throw new HttpError(400, 'Swap a stock or ETF with SOL or USDC');
  await Promise.all(instruments.map(stock));
}
app.post('/v1/swap/build', async (req, res) => {
  const wallet = await session(req.get('Authorization'));
  const { maxPlatformFeeBps, ...body } = buildOrderSchema.parse(req.body);
  await validateSwap(body);
  res.json(await buildWalletSwap(body, wallet, maxPlatformFeeBps));
});
app.post('/v1/swap/order', async (req, res) => {
  const wallet = await session(req.get('Authorization'));
  if (process.env.TABSTOCKS_SWAP_FEE_WALLET) {
    throw new HttpError(426, 'Update TabStocks to review the 1% platform fee before swapping');
  }
  const body = orderSchema.parse(req.body);
  if (body.inputMint === body.outputMint) throw new HttpError(400, 'Choose two different tokens');
  const instruments = [body.inputMint, body.outputMint].filter(mint => mint !== usdc && mint !== sol);
  if (!instruments.length) throw new HttpError(400, 'Choose at least one stock or ETF');
  await Promise.all(instruments.map(stock));
  const result = await swapRequest('order', { ...body, taker: wallet });
  if (!result.transaction) { res.json(result); return; }
  if (!result.requestId) throw new HttpError(502, 'Jupiter returned an incomplete order');
  const lastValidBlockHeight = typeof result.lastValidBlockHeight === 'string' ? result.lastValidBlockHeight : undefined;
  const orderToken = await issueToken('swap', wallet, { requestId: result.requestId,
    messageHash: messageHash(result.transaction), lastValidBlockHeight }, '2m');
  res.json({ ...result, orderToken });
});
app.post('/v1/swap/execute', async (req, res) => {
  const wallet = await session(req.get('Authorization'));
  const { orderToken, signedTransaction } = z.object({
    orderToken: z.string().max(4096), signedTransaction: z.string().min(1).max(4096),
  }).parse(req.body);
  const order = await readToken('swap', orderToken);
  if (order.sub !== wallet || typeof order.requestId !== 'string' ||
    order.messageHash !== messageHash(signedTransaction)) throw new HttpError(400, 'Signed transaction does not match the order');
  const values = { signedTransaction, requestId: order.requestId,
    ...(typeof order.lastValidBlockHeight === 'string' && { lastValidBlockHeight: order.lastValidBlockHeight }),
  };
  res.json(await swapRequest('execute', values));
});

app.use((_req, res) => res.status(404).json({ error: 'Route not found' }));
const errors: express.ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) { res.status(error.status).json({ error: error.message }); return; }
  if (error instanceof z.ZodError || error.status === 400) {
    res.status(400).json({ error: 'Invalid request' }); return;
  }
  if (error.status === 413) { res.status(413).json({ error: 'Request too large' }); return; }
  console.error('Request failed', error instanceof Error ? error.name : 'unknown',
    typeof error?.code === 'string' || typeof error?.code === 'number' ? error.code : '');
  res.status(503).json({ error: 'TabStocks is temporarily unavailable' });
};
app.use(errors);
export default app;
