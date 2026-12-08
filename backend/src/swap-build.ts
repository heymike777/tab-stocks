import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  blockhash,
  compileTransaction,
  compressTransactionMessageUsingAddressLookupTables,
  createSolanaRpc,
  createTransactionMessage,
  getBase58Decoder,
  getBase64EncodedWireTransaction,
  getCompiledTransactionMessageDecoder,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Instruction,
} from '@solana/kit';
import { z } from 'zod';
import { HttpError } from './services.js';
import { associatedTokenProgram, platformFee, simulatedPlatformFee, swapFeeBasisPoints } from './swap-fee.js';
import { orderSchema } from './swaps.js';
import { walletAddress } from './wallet.js';

const computeBudget = address('ComputeBudget111111111111111111111111111111');
const maxComputeUnits = 1_400_000;
const quoteLifetimeMs = 45_000;
const maxWireBytes = 1_100; // Leave room under Solana's 1232-byte limit for wallet instructions.
const rpcClients = (process.env.SOLANA_RPC_URL ? [process.env.SOLANA_RPC_URL] :
  ['https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com']).map(url => createSolanaRpc(url));
const amount = orderSchema.shape.amount;

const instructionSchema = z.object({
  programId: walletAddress,
  accounts: z.array(z.object({ pubkey: walletAddress, isSigner: z.boolean(), isWritable: z.boolean() })),
  data: z.base64(),
});
const buildSchema = z.object({
  inputMint: walletAddress,
  outputMint: walletAddress,
  inAmount: amount,
  outAmount: amount,
  otherAmountThreshold: amount,
  swapMode: z.literal('ExactIn'),
  setupInstructions: z.array(instructionSchema),
  swapInstruction: instructionSchema,
  cleanupInstruction: instructionSchema.nullish(),
  otherInstructions: z.array(instructionSchema),
  addressesByLookupTableAddress: z.record(walletAddress, z.array(walletAddress).max(256)).nullable(),
  transactionVersion: z.literal(0).optional(),
  blockhashWithMetadata: z.object({
    blockhash: z.array(z.number().int().min(0).max(255)).length(32),
    lastValidBlockHeight: z.number().int().positive(),
  }),
});

type RouteInstruction = z.infer<typeof instructionSchema>;
type SwapRequest = z.infer<typeof orderSchema>;

async function simulateSwap(transaction: ReturnType<typeof getBase64EncodedWireTransaction>) {
  for (const rpc of rpcClients) {
    try {
      return await rpc.simulateTransaction(transaction, {
        encoding: 'base64', commitment: 'confirmed', replaceRecentBlockhash: true, sigVerify: false,
      }).send({ abortSignal: AbortSignal.timeout(4500) });
    } catch {
      // Try the next RPC only if the previous one could not return a simulation result.
    }
  }
  throw new HttpError(503, 'Could not simulate the swap on Solana');
}

function toInstruction(instruction: RouteInstruction): Instruction {
  return {
    programAddress: address(instruction.programId),
    accounts: instruction.accounts.map(account => ({
      address: address(account.pubkey),
      role: account.isSigner
        ? (account.isWritable ? AccountRole.WRITABLE_SIGNER : AccountRole.READONLY_SIGNER)
        : (account.isWritable ? AccountRole.WRITABLE : AccountRole.READONLY),
    })),
    data: Buffer.from(instruction.data, 'base64'),
  };
}

function computeLimit(units: number): Instruction {
  const data = Buffer.alloc(5);
  data.writeUInt8(2, 0);
  data.writeUInt32LE(units, 1);
  return { programAddress: computeBudget, data };
}

async function getRoute(input: SwapRequest, taker: string, feeAccount?: string) {
  const key = process.env.JUPITER_API_KEY;
  if (!key) throw new HttpError(503, 'Jupiter swaps are temporarily unavailable');
  const url = new URL('https://api.jup.ag/swap/v2/build');
  url.search = new URLSearchParams({
    ...input, taker, transactionVersion: '0', maxBytes: '1000',
    ...(feeAccount && { platformFeeBps: String(swapFeeBasisPoints), feeAccount }),
  }).toString();
  const response = await fetch(url, { headers: { 'x-api-key': key }, signal: AbortSignal.timeout(7000) });
  if (response.status === 400) throw new HttpError(422, 'Jupiter could not build a route for this pair and amount');
  if (!response.ok) throw new HttpError(response.status === 429 ? 429 : 502, 'Jupiter swap service unavailable');
  const route = buildSchema.safeParse(await response.json().catch(() => undefined));
  if (!route.success) throw new HttpError(502, 'Jupiter returned an invalid swap route');
  const parsed = route.data;
  if (parsed.inputMint !== input.inputMint || parsed.outputMint !== input.outputMint ||
    parsed.inAmount !== input.amount || BigInt(parsed.otherAmountThreshold) > BigInt(parsed.outAmount)) {
    throw new HttpError(502, 'Jupiter returned a route that does not match the swap');
  }
  return parsed;
}

export async function buildWalletSwap(input: SwapRequest, taker: string, disclosedBps?: number) {
  const fee = await platformFee(input.inputMint, input.outputMint, disclosedBps);
  const route = await getRoute(input, taker, fee?.account);
  if (fee && !route.swapInstruction.accounts.some(account => account.pubkey === fee.account && account.isWritable)) {
    throw new HttpError(502, 'Jupiter omitted the TabStocks platform fee account');
  }
  const instructions = [
    ...route.setupInstructions, route.swapInstruction,
    ...(route.cleanupInstruction ? [route.cleanupInstruction] : []), ...route.otherInstructions,
  ];
  if (instructions.some(instruction => instruction.programId === computeBudget ||
    instruction.accounts.some(account => account.isSigner && account.pubkey !== taker))) {
    throw new HttpError(502, 'Jupiter returned an unsupported route for Seeker Wallet');
  }
  const addresses = Object.fromEntries(Object.entries(route.addressesByLookupTableAddress ?? {})
    .map(([table, entries]) => [table, entries.map(entry => address(entry))]));
  const base = setTransactionMessageFeePayer(address(taker), createTransactionMessage({ version: 0 }));
  const routeInstructions = instructions.map(toInstruction);
  function compile(units: number, lifetime: Parameters<typeof setTransactionMessageLifetimeUsingBlockhash>[0]) {
    const message = appendTransactionMessageInstructions([computeLimit(units), ...routeInstructions], base);
    return compileTransaction(compressTransactionMessageUsingAddressLookupTables(
      setTransactionMessageLifetimeUsingBlockhash(lifetime, message), addresses,
    ));
  }

  const simulationTransaction = compile(maxComputeUnits, {
    blockhash: blockhash(getBase58Decoder().decode(Uint8Array.from(route.blockhashWithMetadata.blockhash))),
    lastValidBlockHeight: BigInt(route.blockhashWithMetadata.lastValidBlockHeight),
  });
  const simulationWire = getBase64EncodedWireTransaction(simulationTransaction);
  if (Buffer.from(simulationWire, 'base64').length > maxWireBytes) {
    throw new HttpError(422, 'This route leaves too little room for Seeker Wallet protections');
  }
  const simulation = await simulateSwap(simulationWire);
  const { value, context } = simulation;
  if (value.err === 'InsufficientFundsForFee' || value.err === 'AccountNotFound') {
    throw new HttpError(422, 'Add SOL to cover the network fee and any account deposit');
  }
  if (value.err) {
    if (value.logs?.includes('Program log: Error: Account is frozen')) {
      throw new HttpError(422, 'A token account used by this swap is frozen');
    }
    throw new HttpError(422, 'The swap could not be simulated. Check the amount and wallet balances');
  }
  if (!value.replacementBlockhash || !value.unitsConsumed || context.slot > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new HttpError(503, 'Solana returned incomplete simulation data');
  }

  const simulatedUnits = Number(value.unitsConsumed);
  const units = Math.min(maxComputeUnits, Math.max(Math.ceil(simulatedUnits * 1.25), simulatedUnits + 50_000));
  // Seeker Wallet sets any priority price at approval. Only provide the estimated CU limit.
  const transaction = getBase64EncodedWireTransaction(compile(units, value.replacementBlockhash));
  const { staticAccounts } = getCompiledTransactionMessageDecoder().decode(simulationTransaction.messageBytes);
  const keys = [...staticAccounts, ...(value.loadedAddresses?.writable ?? []), ...(value.loadedAddresses?.readonly ?? [])];
  const quotedFee = fee ? simulatedPlatformFee(fee, keys, value) : undefined;
  if (quotedFee?.mint === input.inputMint &&
    BigInt(quotedFee.amount) !== BigInt(input.amount) * BigInt(swapFeeBasisPoints) / 10_000n) {
    throw new HttpError(502, 'Jupiter returned an unexpected TabStocks platform fee');
  }
  const deposits = new Set(route.setupInstructions.filter(instruction =>
    instruction.programId === associatedTokenProgram && instruction.accounts[0]?.pubkey === taker,
  ).map(instruction => instruction.accounts[1]?.pubkey));
  let deposit = 0n;
  if (value.preBalances && value.postBalances) {
    for (const [index, account] of keys.entries()) {
      if (deposits.has(account) && value.preBalances[index] === 0n) {
        deposit += value.postBalances[index] ?? 0n;
      }
    }
  }
  return {
    inputMint: route.inputMint, outputMint: route.outputMint, inAmount: route.inAmount,
    outAmount: route.outAmount, otherAmountThreshold: route.otherAmountThreshold, swapMode: route.swapMode, taker,
    transaction, expiresInMs: quoteLifetimeMs, minContextSlot: Number(context.slot),
    networkFeeLamports: value.fee?.toString(),
    accountDepositLamports: value.preBalances && value.postBalances ? deposit.toString() : undefined,
    platformFee: quotedFee,
  };
}
