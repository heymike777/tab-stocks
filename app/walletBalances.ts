import { address, createSolanaRpc, type Address } from '@solana/kit';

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
