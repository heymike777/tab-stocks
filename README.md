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

## Firebase on Android

The [Firebase Android app](https://console.firebase.google.com/project/tabstocks/settings/general) is registered as `app.tabstocks`. Put its client config at `app/android/app/google-services.json`. The file is ignored by Git. Android builds with that config enable FCM and Crashlytics. A checkout without it can still build for wallet testing.

Open **Notifications → Enable notifications** on an Android device or emulator with Google Play services. After permission is granted, the app registers with FCM and handles refreshed tokens. Notification messages appear in the app while it is open and in the **Price alerts** channel while it is in the background. Tapping the notification opens its title and message in the app. In a debug build, tap **Show test FCM token** to use the Firebase Console's **Send test message** flow.

Production alert evaluation and delivery belong to the TabStocks backend. Device registrations and alert rules will live in its SQLite database. The dedicated sender identity, `tabstocks-fcm-sender@tabstocks.iam.gserviceaccount.com`, has the Firebase Cloud Messaging API Admin role. Bind it to the production runtime for Application Default Credentials when the backend is deployed. The sender's notification payload should include a title and body and use the Android channel `alerts_high`. Firebase stores crash reports. Google Analytics, Firestore and Realtime Database are unnecessary for this setup.

Crashlytics collects Android crashes and unhandled React Native errors in configured release builds. The Crashlytics Gradle plugin handles R8 mappings. Run `:app:uploadCrashlyticsSymbolFileRelease` when shipping an Android release to upload its available native symbols. Debug crash collection is off by default. For a test crash, temporarily enable `crashlytics_debug_enabled` in [the React Native Firebase config](app/firebase.json), rebuild, trigger a crash on a test device with `adb shell am crash app.tabstocks`, then reopen the app and check [Crashlytics](https://console.firebase.google.com/project/tabstocks/crashlytics). Restore the debug flag after testing.

## Solana Mobile integration

The [wallet adapter](app/wallet.ts) connects through Mobile Wallet Adapter on Android and shows the Seeker Connect button when the SDK detects a certified wallet. The [wallet test screen](app/App.tsx) asks the wallet to sign a message or an expired memo-only test transaction. The application has no transaction submission path in this milestone.

To test on an Android emulator, install the Fake Wallet from the [Solana Mobile Adapter release](https://github.com/solana-mobile/mobile-wallet-adapter/releases/tag/v2.1.1). Open TabStocks, tap **Connect wallet**, approve the request, then approve **Sign test message** and **Sign simulated transaction**. The memo transaction is intended for this signing check and never enters a broadcast flow.

## Template provenance

The first commit, `dc894fcd2d94705daec0d3005d60353417c025de`, is the untouched output of `npx solana-mobile@0.6.0 create tabstocks --template expo-kit-minimal --skip-install --skip-git`. The app was then migrated to React Native Community CLI 0.88.1 with native Android and iOS projects. See [the migration notes](docs/TEMPLATE_MIGRATION.md).

## Status

See [progress](docs/PROGRESS.md) and [open verification items](docs/UNVERIFIED.md). Market data, the backend alert worker and the signed release are planned milestones. Android is the hackathon target.
