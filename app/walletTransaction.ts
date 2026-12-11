import {
  getCompiledTransactionMessageDecoder,
  getCompiledTransactionMessageEncoder,
  getPublicKeyFromAddress,
  getTransactionDecoder,
  getTransactionEncoder,
  verifySignature,
  type Address,
  type CompiledTransactionMessage,
  type ReadonlyUint8Array,
  type Transaction,
} from '@solana/kit';

const walletPrograms = {
  Lighthouse: 'L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95',
  'Compute Budget': 'ComputeBudget111111111111111111111111111111',
};

export class WalletSubmissionUnknownError extends Error {
  constructor() {
    super('Seeker Wallet did not return a submission result. Check your wallet activity before trying again.');
  }
}

export class WalletTransactionChangedError extends Error {
  constructor(readonly change: 'lifetime' | 'message', readonly programs: string[] = []) {
    const detail = programs.length ? ' (' + programs.join(', ') + ')' : '';
    super('Seeker Wallet changed the ' + (change === 'lifetime' ? 'transaction lifetime' : 'quoted transaction') +
      detail + '. Review the refreshed quote and try again.');
  }
}

function sameBytes(first: ReadonlyUint8Array, second: ReadonlyUint8Array) {
  return first.length === second.length && first.every((byte, index) => byte === second[index]);
}

function instructionsFor(message: CompiledTransactionMessage, program: string) {
  if (message.version === 1) return [];
  return message.instructions
    .filter(instruction => message.staticAccounts[instruction.programAddressIndex] === program)
    .map(instruction => Array.from(instruction.data ?? []));
}

function describeChange(original: ReadonlyUint8Array, returned: ReadonlyUint8Array): WalletTransactionChangedError {
  try {
    const decoder = getCompiledTransactionMessageDecoder();
    const expected = decoder.decode(original);
    const actual = decoder.decode(returned);
    if (expected.lifetimeToken !== actual.lifetimeToken &&
      sameBytes(original, getCompiledTransactionMessageEncoder().encode({ ...actual, lifetimeToken: expected.lifetimeToken }))) {
      return new WalletTransactionChangedError('lifetime');
    }
    // The program list is diagnostic only. It never authorizes a modified message.
    const programs = Object.entries(walletPrograms).filter(([, program]) =>
      JSON.stringify(instructionsFor(expected, program)) !== JSON.stringify(instructionsFor(actual, program)),
    ).map(([name]) => name);
    return new WalletTransactionChangedError('message', programs);
  } catch {
    return new WalletTransactionChangedError('message');
  }
}

export async function applyWalletSignature(original: Transaction, returned: Uint8Array, signer: Address) {
  let signed: Transaction;
  try {
    signed = getTransactionDecoder().decode(returned);
  } catch {
    throw new Error('Seeker Wallet returned an invalid signed transaction.');
  }
  const signature = signed.signatures[signer];
  if (!signature) throw new Error('The connected Seeker account did not sign the transaction.');

  const publicKey = await getPublicKeyFromAddress(signer);
  if (!await verifySignature(publicKey, signature, original.messageBytes)) {
    if (!sameBytes(original.messageBytes, signed.messageBytes) &&
      await verifySignature(publicKey, signature, signed.messageBytes)) {
      throw describeChange(original.messageBytes, signed.messageBytes);
    }
    throw new Error('Seeker Wallet returned an invalid transaction signature.');
  }

  // Forward the quoted message and retain any signatures supplied with the order.
  return getTransactionEncoder().encode({
    messageBytes: original.messageBytes,
    signatures: { ...original.signatures, [signer]: signature },
  });
}
