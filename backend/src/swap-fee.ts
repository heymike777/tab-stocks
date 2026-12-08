import { address, getAddressEncoder, getProgramDerivedAddress, type TokenBalance } from '@solana/kit';
import { HttpError } from './services.js';
import { walletAddress } from './wallet.js';

export const solMint = 'So11111111111111111111111111111111111111112';
export const usdcMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const swapFeeBasisPoints = 100;
export const associatedTokenProgram = address('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const tokenProgram = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const addressEncoder = getAddressEncoder();

export async function platformFee(inputMint: string, outputMint: string, disclosedBps?: number) {
  const wallet = process.env.TABSTOCKS_SWAP_FEE_WALLET;
  if (!wallet) return;
  if (disclosedBps !== swapFeeBasisPoints) {
    throw new HttpError(426, 'Update TabStocks to review the 1% platform fee before swapping');
  }
  const owner = walletAddress.safeParse(wallet);
  if (!owner.success) throw new HttpError(503, 'Swap fee account configuration is unavailable');
  const mint = [inputMint, outputMint].find(candidate => candidate === solMint || candidate === usdcMint);
  if (!mint) throw new HttpError(400, 'Swap a stock or ETF with SOL or USDC');
  const [account] = await getProgramDerivedAddress({
    programAddress: associatedTokenProgram,
    seeds: [addressEncoder.encode(address(owner.data)), addressEncoder.encode(tokenProgram), addressEncoder.encode(address(mint))],
  });
  return { owner: owner.data, mint, account };
}

type FeeRecipient = NonNullable<Awaited<ReturnType<typeof platformFee>>>;

export function simulatedPlatformFee(recipient: FeeRecipient, keys: readonly string[], balances: {
  preTokenBalances?: readonly TokenBalance[] | null;
  postTokenBalances?: readonly TokenBalance[] | null;
}) {
  const index = keys.indexOf(recipient.account);
  const { preTokenBalances, postTokenBalances } = balances;
  const before = preTokenBalances?.find(balance => balance.accountIndex === index);
  const after = postTokenBalances?.find(balance => balance.accountIndex === index);
  if (index < 0 || !before || !after || [before, after].some(balance => balance.mint !== recipient.mint ||
    (balance.owner !== undefined && balance.owner !== recipient.owner) ||
    (balance.programId !== undefined && balance.programId !== tokenProgram))) {
    throw new HttpError(503, 'Could not verify the platform fee account in simulation');
  }
  const amount = BigInt(after.uiTokenAmount.amount) - BigInt(before.uiTokenAmount.amount);
  if (amount <= 0n) throw new HttpError(422, 'The swap amount is too small to collect the 1% platform fee');
  return { basisPoints: swapFeeBasisPoints, mint: recipient.mint, amount: amount.toString() };
}
