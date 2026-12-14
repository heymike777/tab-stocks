# TabStocks

**Track tokenized stocks and ETFs on Solana, and trade them from your Seeker.** TabStocks puts market discovery, price alerts and wallet execution in one native mobile app. Compare issuer listings, open a candlestick chart, pin a stock to your home screen, or request a Jupiter swap using SOL or USDC.

[Website](https://tabstocks.app/) · [Live API health](https://api.tabstocks.app/healthz) · [Long Tail Seeker track](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data)

## Try it on Seeker

- **Hackathon APK** — [Download TabStocks 1.0.31 for Android][apk]. This signed release includes CoinGecko attribution on Stocks and the Android widget. The [Solana dApp Store build][store-apk] is version 1.0.30.
- **App ID** — `app.tabstocks`. The APK is `arm64-v8a` (Android 7.0 / API 24 or newer). The wallet flow requires a Solana Mobile Seeker with Seeker Wallet set up.
- **Network** — Solana Mainnet. Browse, save a watchlist and set alerts without a wallet. Swapping uses real assets and incurs network fees.
- **Hackathon demo** — The public connect-and-sign walkthrough link is pending.

### Judge walkthrough

1. Install the APK and open **Stocks**. The market data credit appears below search. Open `NVDAx`, switch candle intervals and check the credit below the chart. The catalog also supports issuer and stock/ETF filters.
2. Add the asset to **Watchlist** with the star. Tap the alert icon to choose a price threshold. Open **Alerts** and enable notifications to try background delivery. An alert triggers when the market price meets its condition.
3. Open **Wallet**, tap **Connect with Seeker**, and approve the connection and sign-in message in Seeker Wallet. Connecting and signing in require no funded trade.
4. Return to the asset and tap **Buy** or **Sell**. Select SOL or USDC, enter an amount and review the automatically refreshed quote, expected output and fees. To test execution, use your own funded wallet and approve a small swap in Seeker Wallet. TabStocks checks the submitted signature on-chain for confirmation.
5. Add **Price & Chart** from the Android home-screen widget picker and select a token. The credit below the widget chart opens the data provider. Tap the widget chart to reopen the corresponding market.

Hackathon APK SHA-256 is `08a6fc58366f6037545fe21e98d00bbef3b24f2d120b725ad5f934cfb4544fcc`.

## Screenshots

<p>
  <img src="docs/screenshots/android-markets.png" width="205" alt="TabStocks on Android showing the tokenized stock market grid" />
  <img src="docs/screenshots/android-chart.png" width="205" alt="TabStocks on Android showing the Tesla xStock candlestick chart" />
  <img src="docs/screenshots/android-price-alert.png" width="205" alt="TabStocks on Android showing a new price alert for NVIDIA xStock" />
</p>

Android screenshots from the Solana dApp Store listing. Prices shown are historical snapshots. Market data provided by [CoinGecko](https://www.coingecko.com/).

## How CoinGecko API is used

CoinGecko drives the catalog, market grid, detailed charts and alert checks. The mobile app makes HTTPS requests to the TabStocks backend. Only the backend calls CoinGecko with a key. See [`backend/src/market.ts`](backend/src/market.ts) for the upstream requests and [`backend/src/index.ts`](backend/src/index.ts) for the app-facing API.

| CoinGecko endpoint | What TabStocks does with it |
| --- | --- |
| `GET /rwas/{id}`, `GET /rwas/issuers/{id}` and `GET /coins/{id}` | Builds and classifies a mint-level stock and ETF catalog. The server selects Solana listings from xStocks, Ondo Finance, Backpack Securities and Securitize and keeps the issuer visible so similarly named tokens can be distinguished. |
| `GET /coins/markets` | Fetches USD prices, 24-hour changes, volume and seven-day sparklines in batches. The same price feed powers threshold checks for alerts. |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | Finds pools that contain the requested token and selects the returned pool with the highest reported USD reserve. |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | Supplies minute, hour and day candles for the token's side of the pool. The app exposes 1m, 5m, 15m, 1h, 4h and 1d views. |
| `GET /onchain/networks/solana/tokens/{mint}` | Reads token decimals so swap amounts can be converted accurately between the UI and Solana base units. |

The deployed backend uses the Analyst plan for expanded RWA discovery. It caches the catalog, quotes, pool selection and candles, and can label eligible cached data as stale during an upstream outage. A local backend with no CoinGecko key starts with six xStocks and uses GeckoTerminal for on-chain prices and candles.

The current source code shows linked market-data credit on the Stocks grid, stock chart, Watchlist and Android Price &amp; Chart widget. The credit points to GeckoTerminal when it supplies the data. [CoinGecko attribution guide](https://brand.coingecko.com/resources/attribution-guide)

## How Solana Mobile is used

- **Native app.** React Native Community CLI and native Android sources under [`app/android/`](app/android). The Seeker release uses [`@solana-mobile/seeker-connect-react-native`](app/package.json).
- **Wallet connection and proof of ownership.** The app requires a certified Seeker wallet for trading. Seeker Connect authorizes the user's selected wallet account and signs a short-lived sign-in challenge. The backend verifies the signature before issuing a session. Wallet keys stay in the wallet. See [`app/wallet.ts`](app/wallet.ts) and [`backend/src/wallet.ts`](backend/src/wallet.ts).
- **Swap signing and submission.** The backend requests a Jupiter Metis plan through Swap v2 `/build`, constructs and simulates a versioned transaction, and returns it unsigned. Seeker Wallet presents the transaction for review and signs and sends it through Seeker Connect. TabStocks looks up confirmation using the returned signature. When enabled on the backend, the app displays the 1% TabStocks fee separately from network fees and account deposits. See [`app/Trade.tsx`](app/Trade.tsx) and [`backend/src/swap-build.ts`](backend/src/swap-build.ts).
- **App identity.** The [Digital Asset Links statement](https://tabstocks.app/.well-known/assetlinks.json) binds the domain to `app.tabstocks` and the release signing certificate.
- **Mobile features.** The Android home-screen widget shows a selected token's price and chart and opens the asset in TabStocks. Firebase Cloud Messaging delivers price alerts in the background. Firebase anonymous authentication lets users register for alerts without connecting a wallet.

The hackathon APK targets a physical Seeker for connect and sign. An Android emulator is useful for browsing the app and checking its native UI. The release wallet flow specifically requires Seeker Wallet.

## Run from source

### Android

Use Node.js 24 (the app requires at least 22.11), JDK 17 and the Android SDK. Install **Android SDK Platform 37**, **Build-Tools 37.0.0** and **NDK 27.1.12297006**. Start an emulator or connect an Android device with USB debugging enabled. Run these commands from the repository root.

```sh
cd app
npm ci
npm run android
```

If Metro is needed separately, run `npm start` in `app/`. The app uses the deployed HTTPS API by default. Local browsing requires no CoinGecko key and no Firebase file. For alerts, FCM and Crashlytics in a local build, register `app.tabstocks` in your own Firebase project, enable anonymous authentication and put that Android client config at `app/android/app/google-services.json`. It is Git-ignored. Point the client at a backend configured for the same Firebase project when testing that fork's alert flow.

### Backend

The deployed API runs on Vercel with Node.js 24 and Firestore. Run the backend independently from the repository root. [Live API health](https://api.tabstocks.app/healthz)

```sh
cd backend
npm ci
cp .env.example .env
node --env-file=.env --watch --import tsx src/dev.ts
```

Check the local API from another terminal.

```sh
curl -fsS http://127.0.0.1:3000/healthz
curl -fsS http://127.0.0.1:3000/v1/stocks
```

The [credential-free example environment](backend/.env.example) is the configuration reference. Keep every real value in the ignored backend `.env` or your deployment's server-side secret settings.

| Variable | Use |
| --- | --- |
| `PORT` | Local HTTP port, default `3000`. |
| `COINGECKO_API_KEY`, `COINGECKO_PLAN` | CoinGecko server credential and plan. Use `analyst` with a key that has Analyst access to enable issuer discovery. |
| `SESSION_SECRET`, `CRON_SECRET` | Independent random secrets for wallet authentication and the scheduled alert checker. |
| `GOOGLE_CLOUD_PROJECT`, `GOOGLE_WIF_AUDIENCE`, `GOOGLE_SERVICE_ACCOUNT` | Firestore/FCM project and production workload identity configuration. The backend uses ADC locally, or `FIRESTORE_EMULATOR_HOST` for local Firestore testing. The Firebase project must match the one used by the app. |
| `JUPITER_API_KEY`, `SOLANA_RPC_URL` | Jupiter server credential and optional mainnet RPC override for transaction simulation. |
| `TABSTOCKS_SWAP_FEE_WALLET` | Optional public fee wallet address. Initialize its mainnet USDC and wrapped SOL associated token accounts before turning on the fee. |

Useful API routes are `GET /v1/stocks`, `GET /v1/stocks/:mint/chart?interval=1h`, `POST /v1/auth/challenge`, `POST /v1/auth/verify`, `GET /v1/alerts` and `POST /v1/swap/build`. The [Vercel cron definition](backend/vercel.json) checks alert conditions every minute. Firestore rules deny direct client access. Device registration and alert storage go through the authenticated backend.

### Checks and release build

```sh
(cd app && npm run typecheck && npm test -- --runInBand)
(cd backend && npm run typecheck && node --import tsx --test src/*.test.ts)
```

To build a signed ARM64 release, run `./scripts/release.sh` from the repository root with `TABSTOCKS_SIGNING_ENV_FILE` pointing to your private signing config. The script documents the required Gradle properties and outputs `app/android/app/build/outputs/apk/release/app-release.apk`. For the published Seeker identity, use the certificate bound to the domain. For a fork, publish Digital Asset Links for your own identity and certificate. Keep signing keys outside Git.

To preview the website locally, run `node landing/build.mjs` and then `python3 -m http.server 4180 --bind 127.0.0.1 --directory landing/dist` from the repository root.

## What was built during Long Tail

TabStocks started on **5 December 2026** during the 1–15 December build window. The [root commit][template] preserves the unmodified output of `npx solana-mobile@0.6.0 create tabstocks --template expo-kit-minimal --skip-install --skip-git`. The next commit migrated the project to React Native Community CLI with native Android and iOS directories. The current Android project builds with Gradle. [Template migration notes](docs/TEMPLATE_MIGRATION.md)

During the event, TabStocks added the CoinGecko-backed multi-issuer catalog and candles, the signed Android release and Seeker Connect flow, price alerts and Android widgets, and Jupiter swap execution with SOL and USDC. The [commit history][history] shows the scaffold and the subsequent implementation.

## License

[Apache 2.0](LICENSE)

[apk]: https://github.com/heymike777/tab-stocks/releases/download/v1.0.31/TabStocks-1.0.31-arm64.apk
[store-apk]: https://solanaappstore.com/a/03e167f7e0ccf6f048e500a988663acba18b137f03805058e4dcf3856f71027c.apk
[history]: https://github.com/heymike777/tab-stocks/commits/main/
[template]: https://github.com/heymike777/tab-stocks/commit/dc894fcd2d94705daec0d3005d60353417c025de
