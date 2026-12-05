import type {
  AuthorizationResult,
  MobileWallet,
} from '@solana-mobile/mobile-wallet-adapter-protocol';
import { SeekerConnect } from '@solana-mobile/seeker-connect-react-native';
import { getAddMemoInstruction } from '@solana-program/memo';
import {
  address,
  type Address,
  appendTransactionMessageInstructions,
  blockhash,
  compileTransaction,
  createTransactionMessage,
  getAddressDecoder,
  getBase64Decoder,
  getBase64Encoder,
  getTransactionDecoder,
  getTransactionEncoder,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit';
import { Platform } from 'react-native';

const chain = 'solana:mainnet';
const identity = { name: 'TabStocks', uri: 'https://tabstocks.example.com' };

type MwaSession = {
  kind: 'mwa';
  address: Address;
  authToken: string;
  accountBase64: string;
};
export type WalletSession = MwaSession | { kind: 'seeker'; address: Address };

// The MWA adapter loads an Android-only native module at import time.
async function transact<T>(
  callback: (wallet: MobileWallet) => Promise<T>,
): Promise<T> {
  const adapter = await import('@solana-mobile/mobile-wallet-adapter-protocol');
  return adapter.transact(callback);
}

export async function seekerAvailable() {
  if (Platform.OS !== 'android') return false;
  await SeekerConnect.configure({ chain, identity });
  return (await SeekerConnect.walletAvailability()) === 'certified';
}

function fromAuthorization(auth: AuthorizationResult): MwaSession {
  const account = auth.accounts[0];
  if (!account) throw new Error('The wallet returned no accounts.');

  return {
    kind: 'mwa',
    address: getAddressDecoder().decode(
      getBase64Encoder().encode(account.address),
    ),
    authToken: auth.auth_token,
    accountBase64: account.address,
  };
}

export async function connectWallet(
  kind: WalletSession['kind'],
): Promise<WalletSession> {
  if (kind === 'seeker') {
    const auth = await SeekerConnect.connect();
    const account = auth.accounts[0];
    if (!account) throw new Error('Seeker Connect returned no accounts.');
    return { kind, address: address(account.address) };
  }

  return transact(async wallet =>
    fromAuthorization(await wallet.authorize({ chain, identity })),
  );
}

async function authorizeSession(
  wallet: MobileWallet,
  session: MwaSession,
): Promise<MwaSession> {
  const auth = await wallet.authorize({
    chain,
    identity,
    auth_token: session.authToken,
    addresses: [session.accountBase64],
  });
  if (
    !auth.accounts.some(account => account.address === session.accountBase64)
  ) {
    throw new Error(
      'The connected account changed. Disconnect and reconnect to continue.',
    );
  }

  return { ...session, authToken: auth.auth_token };
}

export async function signTestMessage(
  session: WalletSession,
): Promise<WalletSession> {
  const message = new TextEncoder().encode(
    `TabStocks wallet check\nWallet: ${
      session.address
    }\nIssued: ${new Date().toISOString()}\nThis only tests message signing.`,
  );
  if (session.kind === 'seeker') {
    const [signed] = await SeekerConnect.signMessages(
      [session.address],
      [message],
    );
    if (!signed?.length)
      throw new Error('The wallet returned no signed message.');
    return session;
  }

  return transact(async wallet => {
    const next = await authorizeSession(wallet, session);
    const {
      signed_payloads: [signed],
    } = await wallet.signMessages({
      addresses: [session.accountBase64],
      payloads: [getBase64Decoder().decode(message)],
    });
    if (!signed) throw new Error('The wallet returned no signed message.');
    return next;
  });
}

export async function signTestTransaction(
  session: WalletSession,
): Promise<WalletSession> {
  const message = setTransactionMessageFeePayer(
    session.address,
    createTransactionMessage({ version: 0 }),
  );
  // An expired lifetime makes the signing check independent of RPC and balances.
  const expired = setTransactionMessageLifetimeUsingBlockhash(
    {
      blockhash: blockhash('11111111111111111111111111111111'),
      lastValidBlockHeight: 0n,
    },
    message,
  );
  const transaction = compileTransaction(
    appendTransactionMessageInstructions(
      [
        getAddMemoInstruction({
          memo: 'TabStocks simulation: wallet signature only, no broadcast',
        }),
      ],
      expired,
    ),
  );
  const payload = getTransactionEncoder().encode(transaction);

  if (session.kind === 'seeker') {
    const [signed] = await SeekerConnect.signTransactions([
      new Uint8Array(payload),
    ]);
    assertSignedTransaction(signed, session.address, transaction.messageBytes);
    return session;
  }

  return transact(async wallet => {
    const next = await authorizeSession(wallet, session);
    const {
      signed_payloads: [signed],
    } = await wallet.signTransactions({
      payloads: [getBase64Decoder().decode(payload)],
    });
    assertSignedTransaction(
      signed ? new Uint8Array(getBase64Encoder().encode(signed)) : undefined,
      session.address,
      transaction.messageBytes,
    );
    return next;
  });
}

function assertSignedTransaction(
  signed: Uint8Array | undefined,
  signer: Address,
  messageBytes: ArrayLike<number>,
) {
  if (!signed) throw new Error('The wallet returned no signed transaction.');
  const decoded = getTransactionDecoder().decode(signed);
  if (!decoded.signatures[signer]?.some(byte => byte !== 0)) {
    throw new Error('The connected account did not sign the transaction.');
  }
  if (
    decoded.messageBytes.length !== messageBytes.length ||
    decoded.messageBytes.some((byte, index) => byte !== messageBytes[index])
  ) {
    throw new Error('The wallet returned a different transaction.');
  }
}

export async function disconnectWallet(session: WalletSession) {
  if (session.kind === 'seeker') {
    await SeekerConnect.disconnect();
    return;
  }
  await transact(wallet =>
    wallet.deauthorize({ auth_token: session.authToken }),
  );
}
