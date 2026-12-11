import type { Address, Signature } from '@solana/kit';

export type WalletSession = { address: Address };

function requireSeeker(): never {
  throw new Error('Open TabStocks on a Solana Mobile Seeker with its wallet set up.');
}

export async function seekerAvailable() {
  return false;
}

export async function restoreWalletAddress(): Promise<Address | undefined> {
  return undefined;
}

export async function connectWallet(): Promise<WalletSession> {
  return requireSeeker();
}

export async function disconnectWallet() {}

export async function signWalletMessage(_session: WalletSession, _text: string): Promise<string> {
  return requireSeeker();
}

export async function signWalletTransaction(_session: WalletSession, _encoded: string): Promise<string> {
  return requireSeeker();
}

export async function sendWalletSwap(_session: WalletSession, _encoded: string, _minContextSlot: number): Promise<Signature> {
  return requireSeeker();
}

export async function signTestTransaction(_session: WalletSession) {
  requireSeeker();
}
