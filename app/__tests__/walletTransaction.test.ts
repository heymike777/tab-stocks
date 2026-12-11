/**
 * @jest-environment node
 * @jest-environment-options {"customExportConditions":["node","node-addons"]}
 */
import { webcrypto } from 'node:crypto';
import { SeekerConnect } from '@solana-mobile/seeker-connect-react-native';
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  blockhash,
  compileTransaction,
  createTransactionMessage,
  generateKeyPair,
  getAddressFromPublicKey,
  getBase58Decoder,
  getBase64EncodedWireTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  partiallySignTransaction,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Instruction,
} from '@solana/kit';
import { applyWalletSignature } from '../walletTransaction';

jest.mock('@solana-mobile/seeker-connect-react-native', () => ({
  SeekerConnect: {
    configure: jest.fn().mockResolvedValue(undefined),
    walletAvailability: jest.fn().mockResolvedValue('certified'),
    signAndSendTransactions: jest.fn(),
  },
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));

const initialBlockhash = blockhash('11111111111111111111111111111111');
const updatedBlockhash = blockhash('SysvarRent111111111111111111111111111111111');
const memo = address('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

async function fixture() {
  const [wallet, cosigner] = await Promise.all([generateKeyPair(), generateKeyPair()]);
  const [owner, otherSigner] = await Promise.all([
    getAddressFromPublicKey(wallet.publicKey),
    getAddressFromPublicKey(cosigner.publicKey),
  ]);
  const base = setTransactionMessageFeePayer(owner, createTransactionMessage({ version: 0 }));
  const quotedInstruction = {
    programAddress: memo,
    accounts: [{ address: otherSigner, role: AccountRole.READONLY_SIGNER } as const],
    data: new Uint8Array([1]),
  };
  function transaction(lifetime = initialBlockhash, extraInstructions: Instruction[] = [], requireCosigner = true) {
    return compileTransaction(appendTransactionMessageInstructions(
      [{ ...quotedInstruction, accounts: requireCosigner ? quotedInstruction.accounts : [] }, ...extraInstructions],
      setTransactionMessageLifetimeUsingBlockhash({ blockhash: lifetime, lastValidBlockHeight: 1n }, base),
    ));
  }
  return { wallet, cosigner, owner, otherSigner, transaction };
}

const globalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
beforeAll(() => {
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: webcrypto });
});
afterAll(() => {
  if (globalCrypto) Object.defineProperty(globalThis, 'crypto', globalCrypto);
  else Reflect.deleteProperty(globalThis, 'crypto');
});

test('preserves the quoted message and the original co-signer even if the wallet re-encodes the response', async () => {
  const { wallet, cosigner, owner, otherSigner, transaction } = await fixture();
  const original = await partiallySignTransaction([cosigner], transaction());
  const signedByWallet = await partiallySignTransaction([wallet], transaction());
  const returned = getTransactionEncoder().encode({
    ...signedByWallet,
    messageBytes: transaction(updatedBlockhash).messageBytes,
  });
  const result = await applyWalletSignature(original, Uint8Array.from(returned), owner);
  const decoded = getTransactionDecoder().decode(result);
  expect(decoded.messageBytes).toEqual(original.messageBytes);
  expect(decoded.signatures[owner]).toEqual(signedByWallet.signatures[owner]);
  expect(decoded.signatures[otherSigner]).toEqual(original.signatures[otherSigner]);
});

test('rejects a signature that only authorizes the updated blockhash', async () => {
  const { wallet, owner, transaction } = await fixture();
  const signed = await partiallySignTransaction([wallet], transaction(updatedBlockhash));
  await expect(applyWalletSignature(transaction(), Uint8Array.from(getTransactionEncoder().encode(signed)), owner))
    .rejects.toMatchObject({ change: 'lifetime', programs: [] });
});

test('identifies Lighthouse and Compute Budget changes without authorizing the modified message', async () => {
  const { wallet, owner, transaction } = await fixture();
  const changed = transaction(initialBlockhash, [
    { programAddress: address('L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95'), data: new Uint8Array([1]) },
    { programAddress: address('ComputeBudget111111111111111111111111111111'), data: new Uint8Array([2, 64, 13, 3, 0]) },
  ]);
  const signed = await partiallySignTransaction([wallet], changed);
  await expect(applyWalletSignature(transaction(), Uint8Array.from(getTransactionEncoder().encode(signed)), owner))
    .rejects.toMatchObject({ change: 'message', programs: ['Lighthouse', 'Compute Budget'] });
});

test('accepts the submission signature when Seeker approves and sends with added wallet instructions', async () => {
  const { sendWalletSwap } = jest.requireActual<typeof import('../wallet')>('../wallet.ts');
  const { wallet, owner, transaction } = await fixture();
  const unsigned = transaction(initialBlockhash, [], false);
  const walletTransaction = transaction(initialBlockhash, [
    { programAddress: address('L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95'), data: new Uint8Array([1]) },
    { programAddress: address('ComputeBudget111111111111111111111111111111'), data: new Uint8Array([3, 10, 0, 0, 0, 0, 0, 0, 0]) },
  ], false);
  const approved = await partiallySignTransaction([wallet], walletTransaction);
  const walletSignature = approved.signatures[owner]!;
  jest.mocked(SeekerConnect.signAndSendTransactions).mockImplementationOnce(async ([payload], options) => {
    expect(getTransactionDecoder().decode(payload).messageBytes).toEqual(unsigned.messageBytes);
    expect(options).toEqual({ minContextSlot: 40, commitment: 'confirmed', skipPreflight: false });
    return [Uint8Array.from(walletSignature)];
  });
  const submitted = await sendWalletSwap({ address: owner }, getBase64EncodedWireTransaction(unsigned), 40);
  expect(submitted).toBe(getBase58Decoder().decode(walletSignature));
});
