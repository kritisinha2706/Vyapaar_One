# VyapaarOne Mobile (`apps/mobile`)

All-in-One Business Management — Flutter mobile app for inventory, orders, billing, payments, and team operations using Riverpod, GoRouter, and Dio.

## Prerequisites

- Flutter `3.47.5` (Dart `3.13.4`) or compatible stable channel
- Running pilot API (`apps/api`) on port `3000` (inproduction local fixture mode)

## Run on Android Emulator

### Default (Verified Authentication)

By default, the app starts with **verified authentication** only (fixture login controls are hidden):

```powershell
cd apps/mobile
flutter pub get
flutter run
```

The default `API_BASE_URL` is `http://10.0.2.2:3000`, which points from the Android emulator to your host machine's `localhost:3000`.

### Development Demo Mode (Local Synthetic Fixtures)

To enable the local fixture login controls in debug/development builds, pass `--dart-define=AUTH_MODE=fixture`:

```powershell
cd apps/mobile
flutter run --dart-define=AUTH_MODE=fixture
```

> **Release & Profile Builds:** Fixture authentication is **never enabled** in production release (`--release`) or profile (`--profile`) builds, even if `AUTH_MODE=fixture` is supplied. Missing or unsupported `AUTH_MODE` values also fail closed to verified authentication.

To target a different API host (physical device on LAN, desktop, or custom port):

```powershell
flutter run --dart-define=API_BASE_URL=http://localhost:3000
```

Example for a physical Android device on your LAN:

```powershell
flutter run --dart-define=API_BASE_URL=http://192.168.1.50:3000
```

## Verify

```powershell
cd apps/mobile
flutter analyze --no-pub
flutter test --no-pub
```

All automated tests run against synthetic fixture data and fake/stub clients; keep live TallyPrime import and posting disabled during development and testing.

## Fixture Identities (Dev-Only `AUTH_MODE=fixture`)

When launched in debug/development mode with `--dart-define=AUTH_MODE=fixture`, the local sign-in screen supports synthetic identities:

- `fixture-owner` (`OWNER`, `VYAPAAR-01`)
- `fixture-accountant` (`ACCOUNTANT`, `VYAPAAR-01`)
- `fixture-other-owner` (`OWNER`, `MERIDIAN-02`)
- `fixture-disabled` (denied by role guard)
- `fixture-unauth` (denied by role guard)

Logout clears the active session and invalidates all user-scoped providers.
