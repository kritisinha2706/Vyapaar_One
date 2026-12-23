# Vyapaar One · Owner Mobile (`apps/mobile`)

Flutter implementation of ticket **S04 · Owner mobile experience** (`M01` Owner Home, `M02` Party & Open Bills, Stock list & detail, and More/Logout) using Riverpod, GoRouter, and Dio.

## Prerequisites

- Flutter `3.47.5` (Dart `3.13.4`) or compatible stable channel
- Running pilot API (`apps/api`) on port `3000` (local synthetic fixture mode)

## Run on Android Emulator

The default `API_BASE_URL` is `http://10.0.2.2:3000`, which points from the Android emulator to your host machine's `localhost:3000`.

```powershell
cd apps/mobile
flutter pub get
flutter run
```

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
flutter analyze
flutter test
```

## Fixture Identities

The local sign-in screen supports:

- `fixture-owner` (`OWNER`, `SS-DEMO`)
- `fixture-accountant` (`ACCOUNTANT`, `SS-DEMO`)
- `fixture-other-owner` (`OWNER`, `OTHER-CO`)
- `fixture-disabled` (denied by role guard)
- `fixture-unauth` (denied by role guard)

Logout clears the active session and invalidates all user-scoped providers.
