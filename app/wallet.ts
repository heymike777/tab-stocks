import { SeekerConnect, SeekerConnectError } from '@solana-mobile/seeker-connect-react-native';
import { getAddMemoInstruction } from '@solana-program/memo';
import {
  address,
  type Address,
  appendTransactionMessageInstructions,
  blockhash,
  compileTransaction,
  createTransactionMessage,
  getBase64Decoder,
  getBase64Encoder,
  getBase58Decoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
  getTransactionEncoder,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  signature,
} from '@solana/kit';
import { Platform } from 'react-native';
import { applyWalletSignature, WalletSubmissionUnknownError } from './walletTransaction';

const chain = 'solana:mainnet';
const identity = { name: 'TabStocks', uri: 'https://tabstocks.app', icon: 'assets/tabstocks-icon.png' };

export type WalletSession = { address: Address };

let configuration: Promise<void> | undefined;

function configureSeeker() {
  configuration ??= SeekerConnect.configure({ chain, identity }).catch(error => {
    configuration = undefined;
    throw error;
  });
  return configuration;
}

export async function seekerAvailable() {
  if (Platform.OS !== 'android') return false;
  await configureSeeker();
  return (await SeekerConnect.walletAvailability()) === 'certified';
}

export async function restoreWalletAddress(): Promise<Address | undefined> {
  if (Platform.OS !== 'android') return;
  await configureSeeker();
  const cached = await SeekerConnect.restore();
  const account = cached?.accounts[0];
  if (cached?.chain === chain && account) return address(account.address);
}

async function requireSeeker() {
  // Seeker Connect can also discover ordinary MWA wallets. This app only
  // launches wallet operations when the certified App Link is available.
  if (!await seekerAvailable()) {
    throw new Error('Open TabStocks on a Solana Mobile Seeker with its wallet set up.');
  }
}

export async function connectWallet(): Promise<WalletSession> {
  await requireSeeker();
  const authorization = await SeekerConnect.connect();
  const [account] = authorization.accounts;
  if (!account || authorization.chain !== chain) {
    await SeekerConnect.disconnect();
    throw new Error('Select a Solana Mainnet account in Seeker Wallet.');
  }
  return { address: address(account.address) };
}

export async function signWalletMessage(session: WalletSession, text: string) {
  await requireSeeker();
  const message = new TextEncoder().encode(text);
  const [signed] = await SeekerConnect.signMessages([session.address], [message]);
  if (!signed) throw new Error('Seeker Wallet returned no signature.');
  if (signed.length === 64) return getBase64Decoder().decode(signed);

  // The MWA format appends the Ed25519 signature to the original message.
  if (signed.length === message.length + 64 && message.every((byte, i) => byte === signed[i])) {
    return getBase64Decoder().decode(signed.subarray(message.length));
  }
  throw new Error('Seeker Wallet returned an invalid message signature.');
}

export async function signTestTransaction(session: WalletSession) {
  const message = setTransactionMessageFeePayer(
    session.address,
    createTransactionMessage({ version: 0 }),
  );
  // An expired lifetime makes the signing check independent of RPC and balances.
  const expired = setTransactionMessageLifetimeUsingBlockhash(
    { blockhash: blockhash('11111111111111111111111111111111'), lastValidBlockHeight: 0n },
    message,
  );
  const transaction = compileTransaction(
    appendTransactionMessageInstructions(
      [getAddMemoInstruction({ memo: 'TabStocks simulation: wallet signature only, no broadcast' })],
      expired,
    ),
  );
  const payload = getBase64Decoder().decode(getTransactionEncoder().encode(transaction));
  await signWalletTransaction(session, payload);
}

export async function signWalletTransaction(session: WalletSession, encoded: string) {
  await requireSeeker();
  const payload = Uint8Array.from(getBase64Encoder().encode(encoded));
  const transaction = getTransactionDecoder().decode(payload);
  if (!(session.address in transaction.signatures)) {
    throw new Error('The quoted transaction does not include your Seeker account.');
  }
  const [signed] = await SeekerConnect.signTransactions([payload]);

  if (!signed) throw new Error('Seeker Wallet returned no signed transaction.');
  return getBase64Decoder().decode(await applyWalletSignature(transaction, signed, session.address));
}

export async function sendWalletSwap(session: WalletSession, encoded: string, minContextSlot: number) {
  await requireSeeker();
  const payload = Uint8Array.from(getBase64Encoder().encode(encoded));
  const transaction = getTransactionDecoder().decode(payload);
  const message = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
  if (message.version !== 0 || message.staticAccounts[0] !== session.address ||
    message.header.numSignerAccounts !== 1 || transaction.signatures[session.address] !== null) {
    throw new Error('The quoted swap is not valid for this Seeker account.');
  }

  let submitted: Uint8Array | undefined;
  try {
    [submitted] = await SeekerConnect.signAndSendTransactions([payload], {
      minContextSlot, commitment: 'confirmed', skipPreflight: false,
    });
  } catch (error) {
    // A disconnected session or transport error can leave the broadcast result unknown.
    if (error instanceof SeekerConnectError &&
      ['request-declined', 'authorization-declined', 'no-wallet-found', 'association-failed',
        'not-configured', 'no-activity', 'invalid-argument'].includes(error.code)) throw error;
    throw new WalletSubmissionUnknownError();
  }
  if (!submitted || submitted.length !== 64 || !submitted.some(byte => byte !== 0)) {
    throw new WalletSubmissionUnknownError();
  }
  return signature(getBase58Decoder().decode(submitted));
}

export async function disconnectWallet() {
  await configureSeeker();
  await SeekerConnect.disconnect();
}
