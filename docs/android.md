# Android build

The Android app is a Tauri v2 shell around the same static files GitHub Pages
serves. `tools/build-www.js` copies exactly the shipped files (the precache
list plus `sw.js`) into `dist/`, and Tauri packages `dist/` into the APK.

- App id: `io.github.mdomokos.planetext` (debug builds: `io.github.mdomokos.planetext.debug`, so both install side by side)
- Version: `package.json` `version`. `versionCode` = major * 1000000 + minor * 1000 + patch (0.1.0 -> 1000).
- Tauri project: `src-tauri/`; generated Android Studio project: `src-tauri/gen/android/`.

## Native bridge

The Android WebView ignores `<a download>`, has no `navigator.share` and no PWA
share target. `MainActivity.kt` adds `window.PlaneTextNative` (a
`@JavascriptInterface` object, no Tauri plugin), and the page uses it only when
it exists, so the browser build is unchanged:

| Call | Does | Used by |
| --- | --- | --- |
| `share(text)` | `ACTION_SEND` chooser, `text/plain` | `app/artefact.js` `share()` |
| `save(name, mime, base64)` | Writes to Downloads through MediaStore (Android 10+, no permission) | `app/artefact.js` `download()` |
| `takeShared()` | Returns text another app shared in (the `ACTION_SEND` intent-filter), once | `app/main.js` |
| `takeSharedImage()` | Returns a photo another app shared in, as a data URL, once. It takes the photo picker's path to the viewer | `app/main.js`, `app/screens/paste.js` |

`share` and `save` return `""` or the error text. Android 7-9 cannot save (the
status line says so); they can still share.

## Prerequisites

JDK 17, Android SDK + NDK, Rust with the Android targets, Node. Environment:

```sh
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME=$HOME/Library/Android/sdk
export NDK_HOME=$ANDROID_HOME/ndk/29.0.14206865
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
npm ci
```

## Build

| Command | Output |
| --- | --- |
| `npm run android:dev` | Runs on a connected device or emulator, debug |
| `npm run android:build` | Debug APK, arm64 only: `src-tauri/gen/android/app/build/outputs/apk/universal/debug/` |
| `npm run android:release` | Signed release APK + AAB, all ABIs: `.../outputs/apk/universal/release/app-universal-release.apk`, `.../outputs/bundle/universalRelease/app-universal-release.aab` |

Add `-- --target aarch64` to `android:release` for a faster arm64-only build.
A release build stops with an error if `keystore.properties` is missing; it
never produces an unsigned APK.

## Signing key

- Keystore: `~/.android/keystores/plane-text-release.jks` (PKCS12, RSA 4096, alias `planetext`, `CN=Plane Text`, valid 10000 days).
- Password: `src-tauri/gen/android/keystore.properties` (mode 600, gitignored), keys `storeFile`, `keyAlias`, `password` (store and key share it), optional `keyPassword`.

**If you lose the keystore or its password, no update can ever be installed
over the app under this id.** Users would have to uninstall (losing their data)
and install a new app id. (If you enrol in Play App Signing, Google holds the
app signing key and this becomes an upload key, which Google can reset.)

Back up both, separately from the repo and not in a synced notes folder:

1. Copy `plane-text-release.jks` to two offline places (an encrypted USB drive and a password-manager file attachment).
2. Store the password from `keystore.properties` in the password manager entry.
3. Check the backup opens: `keytool -list -keystore /path/to/backup.jks -alias planetext` (it prompts for the password).

## CI secrets

`.github/workflows/android-release.yml` reads four repository secrets. Set them
once (each command prompts for the value, or reads it from stdin):

```sh
base64 -i ~/.android/keystores/plane-text-release.jks | gh secret set ANDROID_KEYSTORE_BASE64
gh secret set ANDROID_KEYSTORE_PASSWORD   # paste the password from keystore.properties
gh secret set ANDROID_KEY_ALIAS --body planetext
gh secret set ANDROID_KEY_PASSWORD        # same password (PKCS12 uses one)
```

## Cutting a release

1. Bump `version` in `package.json` (and `npm install` so `package-lock.json` follows). Commit.
2. Tag and push: `git tag v0.2.0 && git push origin main v0.2.0`. The tag must equal `v` + the package.json version or the workflow fails.
3. The workflow runs the tests, builds, verifies the APK signature, and creates the GitHub Release `v0.2.0` with `plane-text-0.2.0.apk`, `.aab` and `SHA256SUMS`.

Running the workflow by hand (Actions > Android release > Run workflow) builds
the same files into a **draft** release instead, for checking before tagging.

Verify a downloaded APK: `apksigner verify --print-certs plane-text-0.2.0.apk`;
the certificate digest must match `keytool -list -v -keystore ~/.android/keystores/plane-text-release.jks`.
