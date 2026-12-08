import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getCompiledTransactionMessageDecoder, getTransactionDecoder } from '@solana/kit';
import { buildWalletSwap } from './swap-build.js';

const taker = '5oNDL3swdQMuPMLHnt7WTHRWJEK4rmczCkQ5zyY34d2V';
const sol = 'So11111111111111111111111111111111111111112';
const stock = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh';
const associatedToken = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const computeBudget = 'ComputeBudget111111111111111111111111111111';
const swapProgram = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const lookupTable = 'SysvarRent111111111111111111111111111111111';
const destination = '11111111111111111111111111111111';
const order = { inputMint: sol, outputMint: stock, amount: '8000000' };

function route() {
  return {
    ...order, inAmount: order.amount, outAmount: '131825', otherAmountThreshold: '130506', swapMode: 'ExactIn',
    setupInstructions: [{
      programId: associatedToken, data: 'AQ==',
      accounts: [{ pubkey: taker, isSigner: true, isWritable: true }, { pubkey: destination, isSigner: false, isWritable: true }],
    }],
    swapInstruction: {
      programId: swapProgram, data: 'Ag==',
      accounts: [{ pubkey: destination, isSigner: false, isWritable: true }],
    },
    otherInstructions: [],
    computeBudgetInstructions: [{ programId: computeBudget, accounts: [], data: 'AwEAAAAAAAAA' }],
    addressesByLookupTableAddress: { [lookupTable]: [destination] },
    blockhashWithMetadata: { blockhash: Array(32).fill(1), lastValidBlockHeight: 150 },
  };
}

function decode(encoded: string) {
  const transaction = getTransactionDecoder().decode(Buffer.from(encoded, 'base64'));
  return getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
}

test('builds a v0 swap for Seeker, using the simulation lifetime and reserving room for wallet instructions', async t => {
  const oldKey = process.env.JUPITER_API_KEY;
  process.env.JUPITER_API_KEY = 'test-jupiter-key';
  t.after(() => {
    if (oldKey === undefined) delete process.env.JUPITER_API_KEY;
    else process.env.JUPITER_API_KEY = oldKey;
  });
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    requests++;
    const url = new URL(input.toString());
    if (url.hostname === 'api.jup.ag') {
      assert.equal(url.pathname, '/swap/v2/build');
      assert.equal(url.searchParams.get('taker'), taker);
      assert.equal(url.searchParams.get('transactionVersion'), '0');
      assert.equal(url.searchParams.get('maxBytes'), '1000');
      assert.equal(url.searchParams.has('tipAmount'), false);
      assert.equal(new Headers(init?.headers).get('x-api-key'), 'test-jupiter-key');
      return Response.json(route());
    }

    const request = JSON.parse(String(init?.body));
    assert.equal(request.method, 'simulateTransaction');
    assert.equal(request.params[1].sigVerify, false);
    const message = decode(request.params[0]);
    assert.equal(message.version, 0);
    assert.equal(message.staticAccounts[0], taker);
    const keys = [...message.staticAccounts, destination];
    return Response.json({
      jsonrpc: '2.0', id: request.id, result: { context: { slot: 30 }, value: {
        err: null, fee: 5000, unitsConsumed: 230000,
        preBalances: keys.map(() => 0),
        postBalances: keys.map(key => key === destination ? 2039280 : 0),
        loadedAddresses: { writable: [destination], readonly: [] },
        replacementBlockhash: { blockhash: lookupTable, lastValidBlockHeight: 151 },
      } },
    });
  });

  const result = await buildWalletSwap(order, taker);
  assert.equal(requests, 2);
  assert.equal(result.networkFeeLamports, '5000');
  assert.equal(result.accountDepositLamports, '2039280');
  assert.equal(result.minContextSlot, 30);
  const message = decode(result.transaction);
  assert.equal(message.version, 0);
  if (message.version !== 0) throw new Error('Expected a v0 message');
  assert.equal(message.header.numSignerAccounts, 1);
  assert.equal(message.lifetimeToken, lookupTable);
  assert.deepEqual(message.instructions.map(ix => message.staticAccounts[ix.programAddressIndex]),
    [computeBudget, associatedToken, swapProgram]);
  assert.equal(Buffer.from(message.instructions[0].data!).readUInt32LE(1), 287500);
  assert.deepEqual(message.addressTableLookups?.[0].writableIndexes, [0]);
});
