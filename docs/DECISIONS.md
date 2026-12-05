# Decisions

## 5 December 2026

- The user approved using `expo-kit-minimal` for the untouched first commit. Current development uses React Native Community CLI for both native projects.
- Wallet connection is available through Seeker Connect when the SDK reports a certified wallet. On other devices the market is read-only. The sign-only test uses an expired memo transaction.
- The Android application ID and iOS bundle identifier are both `app.tabstocks`. Use the same ID for the corresponding Firebase app and store listing. The Seeker Connect identity URL is `https://tabstocks.app`.
