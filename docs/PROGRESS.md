# TabStocks progress

## 5 December 2026

- Official Solana Mobile scaffold committed as the root of the local Git history.
- Native React Native 0.88.1 Android and iOS projects generated. Local Android wallet verification code added for connect, sign message and sign memo.
- [Setup checklist](SETUP_CHECKLIST.md) prepared for CoinGecko Analyst, Firebase, GitHub, backend hosting, RPC and release signing.
- TypeScript, ESLint and the Jest render smoke test passed. The app lockfile contains zero Expo packages.
- Android Debug and unsigned arm64 Release builds passed. The dedicated TabStocks API 35 emulator has Google Play services.
- Verified FCM on the emulator with live messages in the foreground, in the Android tray, and after tapping a notification with the app process stopped.
- Verified a deliberately triggered Android fatal crash in the Firebase Crashlytics report. The release build uploaded the R8 mapping file. Debug crash collection is off by default.
- Deployed the TabStocks API on Vercel Pro, connected `api.tabstocks.app` through Cloudflare and provisioned Firestore Standard in Frankfurt. The Vercel production workload authenticates to Firebase over OIDC.
- Added CoinGecko and GeckoTerminal REST market data, CDN and runtime caching, wallet sessions, watchlists, price alert scheduling and Jupiter Swap v2 order and execution endpoints.
- Connected the Android app to the production API. An emulator signed in through Fake Wallet, loaded the market and NVDAx candles, edited the watchlist, received a scheduled price alert and opened the stock from the notification. Jupiter returned a live quote and the wallet signed a separate test transaction without broadcasting it. The Android test suite checks swap confirmation, signing and submission with mocked network and wallet responses.
