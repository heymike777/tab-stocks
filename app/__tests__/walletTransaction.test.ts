/**
 * @jest-environment node
 * @jest-environment-options {"customExportConditions":["node","node-addons"]}
 */
import { webcrypto } from 'node:crypto';
import { SeekerConnect } from '@solana-mobile/seeker-connect-react-native';
import {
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
  partiallySignTransaction,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Instruction,
} from '@solana/kit';

jest.mock('@solana-mobile/seeker-connect-react-native', () => ({
  SeekerConnect: {
    configure: jest.fn().mockResolvedValue(undefined),
    walletAvailability: jest.fn().mockResolvedValue('certified'),
    signAndSendTransactions: jest.fn(),
  },
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));

const initialBlockhash = blockhash('11111111111111111111111111111111');
const memo = address('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

async function fixture() {
  const wallet = await generateKeyPair();
  const owner = await getAddressFromPublicKey(wallet.publicKey);
  const base = setTransactionMessageFeePayer(owner, createTransactionMessage({ version: 0 }));
  const withLifetime = setTransactionMessageLifetimeUsingBlockhash({ blockhash: initialBlockhash, lastValidBlockHeight: 1n }, base);
  function transaction(extraInstructions: Instruction[] = []) {
    return compileTransaction(appendTransactionMessageInstructions(
      [{ programAddress: memo, data: new Uint8Array([1]) }, ...extraInstructions],
      withLifetime,
    ));
  }
  return { wallet, owner, transaction };
}

const globalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
beforeAll(() => {
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: webcrypto });
});
afterAll(() => {
  if (globalCrypto) Object.defineProperty(globalThis, 'crypto', globalCrypto);
  else Reflect.deleteProperty(globalThis, 'crypto');
});

test('accepts the submission signature when Seeker approves and sends with added wallet instructions', async () => {
  const { sendWalletSwap } = jest.requireActual<typeof import('../wallet')>('../wallet.ts');
  const { wallet, owner, transaction } = await fixture();
  const unsigned = transaction();
  const walletTransaction = transaction([
    { programAddress: address('L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95'), data: new Uint8Array([1]) },
    { programAddress: address('ComputeBudget111111111111111111111111111111'), data: new Uint8Array([3, 10, 0, 0, 0, 0, 0, 0, 0]) },
  ]);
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
