export class WalletSubmissionUnknownError extends Error {
  constructor() {
    super('Seeker Wallet did not return a submission result. Check your wallet activity before trying again.');
  }
}
