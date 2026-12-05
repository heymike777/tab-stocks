# TabStocks

TabStocks is an Android terminal for tokenized stocks and ETFs on Solana, in development for the Long Tail Seeker track. The first milestone exercises wallet connection, message signing and transaction signing with a zero-balance test wallet.

## Landing page

The static landing page is in [`landing/`](landing/). From the repository root, run `python3 -m http.server 4180 --bind 127.0.0.1 --directory landing` and open `http://127.0.0.1:4180`. The page uses local assets and has no build step.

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

The API stores device registrations, watchlists and price alerts in Firestore Standard in Frankfurt. Vercel runs the alert check once per minute and can send Android notifications on `alerts_high`. The production deployment impersonates the dedicated sender through Vercel OIDC and Google Workload Identity Federation. Firestore rules deny direct client access. Crashlytics receives the app's crash reports separately.

Crashlytics collects Android crashes and unhandled React Native errors in configured release builds. The Crashlytics Gradle plugin handles R8 mappings. Run `:app:uploadCrashlyticsSymbolFileRelease` when shipping an Android release to upload its available native symbols. Debug crash collection is off by default. For a test crash, temporarily enable `crashlytics_debug_enabled` in [the React Native Firebase config](app/firebase.json), rebuild, trigger a crash on a test device with `adb shell am crash app.tabstocks`, then reopen the app and check [Crashlytics](https://console.firebase.google.com/project/tabstocks/crashlytics). Restore the debug flag after testing.

## Solana Mobile integration

The [wallet adapter](app/wallet.ts) connects through Mobile Wallet Adapter on Android and shows the Seeker Connect button when the SDK detects a certified wallet. The [wallet test screen](app/App.tsx) asks the wallet to sign a message or an expired memo-only test transaction. The application has no transaction submission path in this milestone.

To test on an Android emulator, install the Fake Wallet from the [Solana Mobile Adapter release](https://github.com/solana-mobile/mobile-wallet-adapter/releases/tag/v2.1.1). Open TabStocks, tap **Connect wallet**, approve the request, then approve **Sign test message** and **Sign simulated transaction**. The memo transaction is intended for this signing check and never enters a broadcast flow.

## Backend API

The Vercel project `danger-valley/tabstocks-api` serves [api.tabstocks.app](https://api.tabstocks.app/healthz). The project uses Node.js 24 and runs in `fra1`. Cloudflare DNS points the `api` subdomain at Vercel.

| Endpoint | Purpose |
| --- | --- |
| `GET /healthz` | API availability |
| `GET /v1/stocks` | Solana stock and ETF listings with USD prices from CoinGecko or GeckoTerminal |
| `GET /v1/stocks/:mint/chart?interval=1h` | OHLCV candles as timestamp, open, high, low, close and volume |
| `POST /v1/auth/challenge` and `POST /v1/auth/verify` | Obtain a session by signing a challenge with the wallet |
| `GET`, `PUT /v1/watchlist` | Read or replace the wallet's saved mints |
| `PUT /v1/devices` | Register an Android FCM token for the wallet |
| `GET`, `POST /v1/alerts` and `DELETE /v1/alerts/:id` | Manage one-time price alerts |
| `POST /v1/swap/order` and `POST /v1/swap/execute` | Get a Jupiter order in base units, sign on-device and submit the signed transaction |

From [`backend/`](backend/), run `npm ci`, `npm run typecheck` and `npm run dev`. Optional server variables are described in [`backend/.env.example`](backend/.env.example). Set `FIRESTORE_EMULATOR_HOST` to a running emulator for local wallet routes. Without a CoinGecko key, the API serves a fixed catalog of six Solana xStocks and gets live prices and candles from GeckoTerminal. A CoinGecko key enables the multi-issuer catalog. The Android app's wallet test screen is still separate from the backend API.

## Template provenance

The first commit, `dc894fcd2d94705daec0d3005d60353417c025de`, is the untouched output of `npx solana-mobile@0.6.0 create tabstocks --template expo-kit-minimal --skip-install --skip-git`. The app was then migrated to React Native Community CLI 0.88.1 with native Android and iOS projects. See [the migration notes](docs/TEMPLATE_MIGRATION.md).

## Status

See [progress](docs/PROGRESS.md) and [open verification items](docs/UNVERIFIED.md). Android is the hackathon target.
