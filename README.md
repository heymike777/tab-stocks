# TabStocks

TabStocks is an Android terminal for tokenized stocks and ETFs on Solana, in development for the Long Tail Seeker track. Browse markets and candlesticks, sign in with a Solana wallet, save stocks, set price alerts and get Jupiter swap quotes.

## Website

Run `node landing/build.mjs` to generate the static website, then preview it with `python3 -m http.server 4180 --bind 127.0.0.1 --directory landing/dist`. Edit the homepage in [home.html](landing/home.html) and the resource pages in [guides.mjs](landing/guides.mjs). Vercel builds `landing/` automatically from `main`.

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

Sign in with a wallet and open **Alerts → Enable notifications** on an Android device or emulator with Google Play services. The app associates its FCM registration with your wallet and syncs refreshed tokens. Create a price alert from a stock screen. Alerts appear in the app in the foreground and in the **Price alerts** Android channel in the background. Tapping a price notification opens the stock. In a debug build, **Show test FCM token** supports Firebase Console test messages.

The API stores device registrations, watchlists and price alerts in Firestore Standard in Frankfurt. Vercel runs the alert check once per minute and can send Android notifications on `alerts_high`. The production deployment impersonates the dedicated sender through Vercel OIDC and Google Workload Identity Federation. Firestore rules deny direct client access. Crashlytics receives the app's crash reports separately.

Crashlytics collects Android crashes and unhandled React Native errors in configured release builds. The Crashlytics Gradle plugin handles R8 mappings. Run `:app:uploadCrashlyticsSymbolFileRelease` when shipping an Android release to upload its available native symbols. Debug crash collection is off by default. For a test crash, temporarily enable `crashlytics_debug_enabled` in [the React Native Firebase config](app/firebase.json), rebuild, trigger a crash on a test device with `adb shell am crash app.tabstocks`, then reopen the app and check [Crashlytics](https://console.firebase.google.com/project/tabstocks/crashlytics). Restore the debug flag after testing.

## Solana Mobile integration

The [wallet adapter](app/wallet.ts) uses Seeker Connect on a Solana Mobile Seeker. The native **Connect with Seeker** button is available when the SDK detects the certified wallet. The app signs a short-lived server challenge for its API session. Market data is readable on other devices.

On a physical Seeker, set up Seeker Wallet, open TabStocks, tap **Connect with Seeker** and approve both the connection and the sign-in message. The domain publishes the [Digital Asset Links statement](https://tabstocks.app/.well-known/assetlinks.json) for `app.tabstocks` and the release signing certificate. [Mobile Wallet Adapter identity verification](https://solana-mobile.github.io/mobile-wallet-adapter/spec/spec.html#dapp-identity-verification)

The [trade screen](app/Trade.tsx) automatically updates a Jupiter Metis quote as the amount or settlement token changes. The backend builds and simulates a versioned transaction via Jupiter Swap v2 `/build`. Tap **Swap** and review the final fees in Seeker Wallet. The wallet can add its protections and priority fee before signing and submitting to Solana. TabStocks checks the resulting signature for confirmation.

To enable the 1% TabStocks trade fee, initialize the mainnet USDC and wrapped SOL associated token accounts for the fee wallet, then set `TABSTOCKS_SWAP_FEE_WALLET` on the backend to its public address. Jupiter collects the fee within the swap, in the settlement token. The app displays the estimated TabStocks fee separately from the base network fee and any token-account deposit. After activation, older app builds must update before requesting another swap.

## Signed Android APK

Run `scripts/release.sh` from the repository root to build the signed ARM64 APK at `app/android/app/build/outputs/apk/release/app-release.apk`. The script reads Gradle signing settings from the private configuration at `~/Projects/keys/tabstocks-android/signing.env`, or from `TABSTOCKS_SIGNING_ENV_FILE` when set. Keep the keystore and its password backed up securely outside the repository. Use `apksigner verify --print-certs` to compare each release's certificate with the published Digital Asset Links statement.

## Backend API

The Vercel project `danger-valley/tabstocks-api` serves [api.tabstocks.app](https://api.tabstocks.app/healthz). The project uses Node.js 24 and runs in `fra1`. Cloudflare DNS points the `api` subdomain at Vercel.

| Endpoint | Purpose |
| --- | --- |
| `GET /healthz` | API availability |
| `GET /v1/stocks` | Solana stock and ETF listings with USD prices from CoinGecko or GeckoTerminal |
| `GET /v1/stocks/:mint` | Token precision for converting Jupiter amounts to and from base units |
| `GET /v1/stocks/:mint/chart?interval=1h` | OHLCV candles as timestamp, open, high, low, close and volume |
| `POST /v1/auth/challenge` and `POST /v1/auth/verify` | Obtain a session by signing a challenge with the wallet |
| `GET`, `PUT /v1/watchlist` | Read or replace the wallet's saved mints |
| `PUT`, `DELETE /v1/devices` | Register or unlink an Android FCM token for the wallet |
| `GET`, `POST /v1/alerts` and `DELETE /v1/alerts/:id` | Manage one-time price alerts |
| `POST /v1/swap/build` | Build and simulate an unsigned Jupiter Metis swap for the authenticated Seeker wallet |
| `POST /v1/swap/order` and `POST /v1/swap/execute` | Jupiter order and execution endpoints for earlier app builds |

From [`backend/`](backend/), run `npm ci`, `npm run typecheck` and `npm run dev`. Server variables are described in [`backend/.env.example`](backend/.env.example). Set `FIRESTORE_EMULATOR_HOST` to a running emulator for local wallet routes. Without a CoinGecko key, the API serves a fixed catalog of six Solana xStocks and gets live prices and candles from GeckoTerminal. A CoinGecko key enables the multi-issuer catalog. The Android client uses the public HTTPS API. API keys stay on the server.

Set `JUPITER_API_KEY` as a sensitive Production variable in the [tabstocks-api Vercel settings](https://vercel.com/danger-valley/tabstocks-api/settings/environment-variables). Set `SOLANA_RPC_URL` there to use a dedicated mainnet RPC for simulation. The default uses Solana's public mainnet RPC with PublicNode as a fallback.

## Template provenance

The first commit, `dc894fcd2d94705daec0d3005d60353417c025de`, is the untouched output of `npx solana-mobile@0.6.0 create tabstocks --template expo-kit-minimal --skip-install --skip-git`. The app was then migrated to React Native Community CLI 0.88.1 with native Android and iOS projects. See [the migration notes](docs/TEMPLATE_MIGRATION.md).

## Status

See [progress](docs/PROGRESS.md) and [open verification items](docs/UNVERIFIED.md). Android is the hackathon target.
