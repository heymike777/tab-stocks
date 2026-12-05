# Decisions

## 5 December 2026

- The user approved using `expo-kit-minimal` for the untouched first commit. Current development uses React Native Community CLI for both native projects.
- The wallet verification screen supports generic Android MWA and shows Seeker Connect when the SDK reports a certified wallet. The local sign-only test uses an expired memo transaction so it needs neither an RPC subscription nor a funded wallet.
- The package ID is `fun.tabstocks.app`. Use the same ID when registering it in Firebase and publishing a release.
