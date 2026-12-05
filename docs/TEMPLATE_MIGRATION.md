# Solana Mobile template migration

On 5 December 2026, the initial commit captured the exact output from the official Solana Mobile CLI.

```sh
npx solana-mobile@0.6.0 create tabstocks --template expo-kit-minimal --skip-install --skip-git
```

Root commit: `dc894fcd2d94705daec0d3005d60353417c025de`. The generated tree was compared with the committed workspace tree before the migration.

The subsequent commit generated `app/android` and `app/ios` with React Native Community CLI for React Native 0.88.1. Android uses application ID `fun.tabstocks.app`. Its Kotlin sources escape the `fun` keyword while retaining the same package name. The manifest declares visibility for Solana Wallet intents.

- Kept the template's [QuickCrypto initialization](../app/polyfill.js) and imported it first in [the native entry point](../app/index.js).
- Ported the Seeker Connect identity, availability check and signing flow to [the wallet adapter](../app/wallet.ts). Generic Android wallets use the Solana Mobile Wallet Adapter protocol directly.
- Replaced the template's send-memo demo with a sign-only transaction designed to work with an empty Fake Wallet account.
- Used React Native's native build tooling and removed the initial template's dependencies from the current app. The original template stays available in the first commit.

The configured identity URL is a placeholder for local testing. Replace it with the public TabStocks HTTPS URL before a release.
