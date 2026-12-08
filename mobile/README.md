# Vaultora Android starter

**Everything. Organised. Secured.**

Vaultora is a personal information organizer designed to keep important digital and everyday records together in one place. The web prototype organizes logins, bank accounts, cards, identity details, vehicle records, subscriptions, and Wi-Fi information, with support for separate profiles such as personal and family.

**Vaultora Android** is an early, local-only React Native shell—not the web prototype's feature set. It does not yet create a vault or store credentials. **Vaultora Web** remains in `../Vaultora-Refactored` and can still be used on Windows for quick UI debugging. This is not a React Native Windows desktop app.

## Build a debug APK on Windows

Install:

- Node.js 22.13 or newer and npm.
- JDK 17.
- Android Studio with the Android SDK, platform tools, and a compatible Android platform/build tools. Configure `ANDROID_HOME` (or `ANDROID_SDK_ROOT`) and accept the SDK licenses.
- An Android emulator or a USB-debugging-enabled device to run the app; neither is needed just to assemble the APK.

From this directory:

```powershell
npm ci
npm run build:apk
```

The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. The Android Gradle project is generated locally by Expo prebuild and is intentionally ignored by Git. For development on a connected device or emulator, use `npm run android`.

The APK produced here is a **debug** build for development and sideloading, not a Play Store release. A distributable release APK needs a release signing key and a deliberate signing/backup/recovery setup.

## Local storage and current limitations

- The shell does not collect, create, sync, or persist passwords or vault entries.
- `src/security/secureStorage.ts` uses Expo SecureStore, backed by Android Keystore-protected storage, for future opaque vault-encryption key material. It must not be used to store the master password or vault contents.
- The app does not yet implement vault encryption, key generation, master-password unlock, recovery, clipboard handling, or vault data persistence. Do not use this starter for real credentials.
- Keep any future vault payload encrypted before writing it to general app storage. Define key derivation, backup exclusions, device-loss recovery, and authentication/lock behavior before enabling persistence.
- The existing browser prototype has its own Web Crypto and browser-storage implementation; that is separate from native Android SecureStore and is not a substitute for this native setup.

## Windows desktop tradeoff

React Native Windows is a separate community-supported native target and is not a turnkey Expo target. In addition to a Windows native build toolchain, it would need a Windows-specific secure-storage implementation and separate verification. This starter therefore keeps the current browser app as the practical Windows debugging/use surface rather than presenting it as a secure native desktop vault.
