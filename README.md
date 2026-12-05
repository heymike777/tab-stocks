# TabStocks

TabStocks is an Android terminal for tokenized stocks and ETFs on Solana, in development for the Long Tail Seeker track. The first milestone exercises wallet connection, message signing and transaction signing with a zero-balance test wallet.

## Setup

Use Node.js 22.11 or newer, JDK 17 and the Android SDK. Start an Android emulator or connect an Android device with USB debugging enabled. From the repository root:

```sh
cd app
npm ci
npm run android
```

For CI checks, run `npm run typecheck`, `npm run lint` and `npm test -- --runInBand` from `app/`. Cloud accounts and release inputs are listed in [the setup checklist](docs/SETUP_CHECKLIST.md).

## Solana Mobile integration

The [wallet adapter](app/wallet.ts) connects through Mobile Wallet Adapter on Android and shows the Seeker Connect button when the SDK detects a certified wallet. The [wallet test screen](app/App.tsx) asks the wallet to sign a message or an expired memo-only test transaction. The application has no transaction submission path in this milestone.

To test on an Android emulator, install the Fake Wallet from the [Solana Mobile Adapter release](https://github.com/solana-mobile/mobile-wallet-adapter/releases/tag/v2.1.1). Open TabStocks, tap **Connect wallet**, approve the request, then approve **Sign test message** and **Sign simulated transaction**. The memo transaction is intended for this signing check and never enters a broadcast flow.

## Template provenance

The first commit, `dc894fcd2d94705daec0d3005d60353417c025de`, is the untouched output of `npx solana-mobile@0.6.0 create tabstocks --template expo-kit-minimal --skip-install --skip-git`. The app was then migrated to React Native Community CLI 0.88.1 with native Android and iOS projects. See [the migration notes](docs/TEMPLATE_MIGRATION.md).

## Status

See [progress](docs/PROGRESS.md) and [open verification items](docs/UNVERIFIED.md). The market data, backend, push and signed release are planned milestones. Android is the hackathon target.
