# Decisions

## 5 December 2026

- The user approved using `expo-kit-minimal` for the untouched first commit. Current development uses React Native Community CLI for both native projects.
- The wallet verification screen supports generic Android MWA and shows Seeker Connect when the SDK reports a certified wallet. The local sign-only test uses an expired memo transaction so it needs neither an RPC subscription nor a funded wallet.
- The Android application ID and iOS bundle identifier are both `app.tabstocks`. Use the same ID for the corresponding Firebase app and store listing. The MWA and Seeker Connect identity URL is `https://tabstocks.app`.
