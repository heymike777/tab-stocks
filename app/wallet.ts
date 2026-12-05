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
const identity = { name: 'TabStocks', uri: 'https://tabstocks.app' };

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

export async function signWalletMessage(
  session: WalletSession,
  text: string,
): Promise<{ session: WalletSession; signature: string }> {
  const message = new TextEncoder().encode(text);
  if (session.kind === 'seeker') {
    const [signed] = await SeekerConnect.signMessages(
      [session.address],
      [message],
    );
    return { session, signature: messageSignature(signed, message) };
  }

  return transact(async wallet => {
    const next = await authorizeSession(wallet, session);
    const {
      signed_payloads: [signed],
    } = await wallet.signMessages({
      addresses: [session.accountBase64],
      payloads: [getBase64Decoder().decode(message)],
    });
    return {
      session: next,
      signature: messageSignature(
        signed ? getBase64Encoder().encode(signed) : undefined,
        message,
      ),
    };
  });
}

function messageSignature(signed: ArrayLike<number> | undefined, message: Uint8Array) {
  if (!signed) throw new Error('The wallet returned no signed message.');
  const bytes = Uint8Array.from(signed);
  if (bytes.length === 64) return getBase64Decoder().decode(bytes);
  // MWA appends one Ed25519 signature to the original message.
  if (bytes.length === message.length + 64 && message.every((byte, i) => byte === bytes[i])) {
    return getBase64Decoder().decode(bytes.subarray(message.length));
  }
  throw new Error('The wallet returned an invalid message signature.');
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
  const payload = getBase64Decoder().decode(getTransactionEncoder().encode(transaction));
  return (await signWalletTransaction(session, payload)).session;
}

export async function signWalletTransaction(
  session: WalletSession,
  encoded: string,
): Promise<{ session: WalletSession; signedTransaction: string }> {
  const payload = Uint8Array.from(getBase64Encoder().encode(encoded));
  const transaction = getTransactionDecoder().decode(payload);

  if (session.kind === 'seeker') {
    const [signed] = await SeekerConnect.signTransactions([payload]);
    assertSignedTransaction(signed, session.address, transaction.messageBytes);
    return { session, signedTransaction: getBase64Decoder().decode(signed) };
  }

  return transact(async wallet => {
    const next = await authorizeSession(wallet, session);
    const {
      signed_payloads: [signed],
    } = await wallet.signTransactions({
      payloads: [encoded],
    });
    if (!signed) throw new Error('The wallet returned no signed transaction.');
    assertSignedTransaction(new Uint8Array(getBase64Encoder().encode(signed)), session.address, transaction.messageBytes);
    return { session: next, signedTransaction: signed };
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
