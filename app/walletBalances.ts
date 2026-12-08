import { address, createSolanaRpc, type Address, type Signature } from '@solana/kit';

const rpc = createSolanaRpc('https://api.mainnet-beta.solana.com');
const tokenPrograms = [
  address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'),
  address('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'),
];

export const tokenIcons = {
  SOL: require('./assets/tokens/sol.png'),
  USDC: require('./assets/tokens/usdc.png'),
};

export async function readWalletBalances(owner: Address, abortSignal: AbortSignal, commitment: 'confirmed' | 'finalized') {
  const [sol, ...accounts] = await Promise.all([
    rpc.getBalance(owner, { commitment }).send({ abortSignal }),
    ...tokenPrograms.map(programId =>
      rpc.getTokenAccountsByOwner(owner, { programId }, { commitment, encoding: 'jsonParsed' }).send({ abortSignal }),
    ),
  ] as const);
  const tokens = accounts.flatMap(result => result.value.flatMap(({ account }) => {
    if (!('parsed' in account.data)) return [];
    const { mint, state, tokenAmount } = account.data.parsed.info;
    return [{ mint, state, ...tokenAmount }];
  }));
  return { sol: sol.value, tokens };
}

export async function waitForSwapConfirmation(signature: Signature) {
  const deadline = Date.now() + 23000;
  do {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Math.min(5000, deadline - Date.now()));
    try {
      const { value: [status] } = await rpc.getSignatureStatuses([signature], { searchTransactionHistory: true })
        .send({ abortSignal: controller.signal });
      if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') {
        return status.err ? 'failed' : 'confirmed';
      }
    } catch {
      // The wallet already broadcast the transaction. Only retry reading its status.
    } finally {
      clearTimeout(timeout);
    }
    if (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, Math.min(2500, deadline - Date.now())));
    }
  } while (Date.now() < deadline);
  return 'submitted';
}
