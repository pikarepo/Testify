# Go Quiz — Android app

Expo SDK 56 + Expo Router + NativeWind v4. Android only.

## Architecture

```
apps/mobile/src/
  app/                    Expo Router routes (file-based)
    _layout.tsx           Providers, adapter registration, class gate
    (tabs)/_layout.tsx    Bottom tab bar
    (tabs)/index.tsx      Dashboard
    (tabs)/practice.tsx   Practice
    (tabs)/test.tsx       Graded test
    (tabs)/progress.tsx   Progress
    (tabs)/settings.tsx   Settings
  features/               One folder per feature (screen + subcomponents)
  components/ui/          Design-system primitives
  hooks/                  Mobile-only hooks (access, attempt data, scope, theme)
  lib/                    Adapters, formatting, guest class + guest attempts
  providers/              Query, safe area, theme, status bar
  theme/tokens.ts         Raw values for native props
```

Everything else comes from the shared packages — no API client, service or
business rule is duplicated here:

- `app-frontend` — HTTP client, query client, and every data hook
  (`useMe`, `useProgress`, `useQuizBlueprint`, `useStartAttempt`, …), plus the
  `auth` / `theme` / `storage` adapter registries.
- `app-domain` — domain types and `selectCurrentMidterm`.
- `app-shared` — DTOs, schemas and catalog contracts.

The three web adapters are replaced at startup in
`src/lib/adapters/register.ts`: SQLite key-value storage
(`expo-sqlite/kv-store`), a native profile cache, and an `Appearance`-backed
theme adapter. `configureEnrollmentCodeProvider` supplies the guest class code
to the shared HTTP client on every request.

## Design system

- Semantic colour tokens in `global.css` (light + `.dark:root`), mapped to
  Tailwind colours in `tailwind.config.js`. Components never hard-code hex.
- 8-point spacing, four-step type scale, three weights.
- `AppText`, `Button`, `Card`, `Chip`, `Badge`, `ProgressBar`, `Field`,
  `EmptyState`, `ErrorState`, `Skeleton`.
- Bottom tab navigation, large titles, pill filters, hairline-bordered cards.

## Local development

```bash
bun install
cd apps/mobile
cp .env.example .env    # set EXPO_PUBLIC_API_URL for your API
bun run android         # build + install on an emulator/device
bun run typecheck
```

### Expo dev server (phone on the same Wi-Fi)

```bash
cd apps/mobile
bun run dev        # Metro on LAN, port 8081 (expo start --lan --port 8081)
bun run dev:clear  # same, after clearing the Metro cache
bun run dev:tunnel # expo start --tunnel, when phone and PC are not on one LAN
```

`--lan` binds all interfaces and prints a QR code (`exp://<LAN-IP>:8081`); scan it
with Expo Go on a phone joined to the same Wi-Fi. `EXPO_PUBLIC_API_URL` must then be
reachable **from the phone**: use your PC's LAN address
(`http://<YOUR_LAN_IP>:3000/api`, or `:8000` for the API directly) — not `10.0.2.2`,
which only works inside an emulator, and not `localhost`, which is the phone itself.
If the machine has several NICs and Expo picks the wrong one, set
`REACT_NATIVE_PACKAGER_HOSTNAME=<YOUR_LAN_IP>` in `.env` (see `.env.example`).
Fast Refresh connects over the same LAN URL; if the phone cannot reach the PC
(firewall/VPN), use `bun run dev:tunnel` instead. The GRADLE/Metro port is pinned
to 8081 in the scripts so the phone URL stays stable across restarts.

`EXPO_PUBLIC_API_URL` must include the `/api` suffix. It is inlined into the
bundle at build time, so changing it needs a rebuild, not just a reload.

- Emulator: `http://10.0.2.2:3000/api` (the host machine as seen from the AVD)
- Physical device: your machine's LAN address, e.g. `http://<YOUR_LAN_IP>:3000/api`
- Production: `https://go-quiz.duckdns.org/api`

`.env` is git-ignored; `.env.example` is the documented template.

## Building an APK locally

```bash
cd apps/mobile
bunx expo prebuild --platform android --no-install
cd android
./gradlew assembleRelease
# app/build/outputs/apk/release/app-release.apk
```

Requires JDK 17 and the Android SDK (platform 35+). `android/` is generated and
git-ignored; it is not part of the repository.

Without signing env vars this APK is debug-signed (see below) and **cannot be
installed as an update** over a differently-signed build — Android refuses it
and Play Protect warns about the debug certificate.

### Release signing (updates without uninstalling)

`plugins/withAndroidReleaseSigning.js` is registered in `app.json` so every
`expo prebuild` writes a `release` signing config that reads a persistent
keystore from the environment and applies `ANDROID_VERSION_CODE`. Generate
the key **once**, back it up, and reuse it forever — see
[docs/android-release.md](../../docs/android-release.md) for the full setup
(GitHub secrets `ANDROID_KEYSTORE_BASE64` / `ANDROID_KEYSTORE_PASSWORD` /
`ANDROID_KEY_ALIAS` / `ANDROID_KEY_PASSWORD`, version-code policy, and why
losing the keystore forces users to uninstall). CI decodes the base64 secret,
fails loudly if the generated project or finished APK is debug-signed when a
keystore is configured, and auto-increments `versionCode` per run when the
`ANDROID_VERSION_CODE` variable is unset.

## CI

`.github/workflows/android.yml` is **main-only** (cost guard: GitHub Android
Gradle builds are expensive, ~14 min). It builds the release APK on pushes to
`main` that touch the mobile app, the shared packages or the lockfile, and can
be run manually with `workflow_dispatch` from `main` only (optionally also
producing an AAB). It never runs for `test` pushes. Android builds for the
`test` branch run on a local PC before publishing — see
`scripts/android-build-local.sh` and `scripts/publish-test.sh` at the repo root.
It installs
Bun 1.3.14, runs with `--frozen-lockfile`, generates the native project, builds
with Gradle caching, and uploads `go-quiz-android-apk`. Build reports are uploaded
when a build fails.

`EXPO_PUBLIC_API_URL` is read from a repository variable of the same name and
falls back to `https://go-quiz.duckdns.org/api`. Set it under **Settings →
Secrets and variables → Actions → Variables** to point CI builds at another API.

Release signing uses the `ANDROID_KEYSTORE_*` **secrets** described above
(decoded to `$RUNNER_TEMP/release.keystore`, never committed). The workflow
verifies the generated `build.gradle` references `signingConfigs.release`
and that the APK is not signed with the well-known debug certificate before
uploading. Version codes come from the `ANDROID_VERSION_CODE` variable or,
by default, `github.run_number`, so each CI build is installable over the
previous one.

## Account model

Studying works without an account: a student enters the class enrollment code
once, it is stored on the device, and the shared HTTP client sends it with every
class-scoped request. Guests can also take graded tests: questions come from the
API for the verified class, but the attempt, its autosaved draft, grading and
report stay in the device store (`src/lib/student/guest-store.ts`). Guest
attempts never sync to an account; assignments and account-wide progress need a
signed-in student.

Screens read data through `src/hooks/use-student-attempts.ts`, which returns the
server hooks for a signed-in student and the on-device guest implementation for
a guest, mirroring the web build's access-aware hooks.

Native Google sign-in runs in a system browser tab. The app opens the API's
`/auth/google?callbackURL=goquiz://auth/callback`, Google returns to the API's
`/api/auth/callback/google`, and the API redirects to the app's deep link with a
short-lived `handoff` code. The app exchanges that code at
`POST /api/auth/mobile/exchange` for a profile and bearer session token, then
sends the token on later requests. The server must list `goquiz://*` in
`trustedOrigins` (configured in `better-auth.provider.ts`).

This needs an API built from the branch that contains the mobile handoff code
(`apps/api/index.ts` callback wrapper, `auth.controller.ts` `google`/
`mobileExchange`, `mobile-handoff.ts`). If `POST /api/auth/mobile/exchange`
returns 404, the deployed API is older than the app — rebuild and redeploy the
API before testing the APK.

### Google OAuth client setup (same client for dev and production)

Google validates the **redirect URI against the API's host** — `goquiz://` is
only the final hop back into the app and must **not** be a Google redirect URI.
Keep the existing "Dev-supbase" client and set:

| Setting                  | Dev                                              | Production (already live)                              |
| ------------------------ | ------------------------------------------------ | ------------------------------------------------------ |
| Authorized JS origins    | `http://localhost:3000`, `http://localhost:8000` | `https://go-quiz.duckdns.org`                          |
| Authorized redirect URIs | `http://localhost:8000/api/auth/callback/google` | `https://go-quiz.duckdns.org/api/auth/callback/google` |

Your current redirect URI `http://localhost:3000/api/auth/callback/google`
goes to the Next.js server, which proxies `/api/*` to `:8000`, so it works
today — but the API is the canonical callback. Add the `:8000` one alongside.

For a phone or emulator, `localhost` means the device itself. Either set
`BETTER_AUTH_URL` to a host the device can reach (and register that callback in
Google), or forward the ports with
`adb reverse tcp:3000 tcp:3000` (and `tcp:8000` if you use the API directly) and
point `EXPO_PUBLIC_API_URL` at `http://localhost:3000/api`. A missing scheme in
`EXPO_PUBLIC_API_URL` (`localhost:8000/api`) is normalized to `http://`, but the
host still has to be reachable from the device.

One propagation note: Google Console changes can take minutes to hours to
take effect. That's normal — it's Google's side, unchanged by the app.

## F-Droid

Not yet submitted, and not yet verified. Notes for a future submission:

- F-Droid builds from source, so it needs a reproducible `fclone` build; the
  generated `android/` directory must be produced by `expo prebuild` inside the
  build recipe.
- Gradle must run offline against a pre-fetched dependency cache, or with the
  F-Droid `srclib`/`maven` mirrors; the Expo/RN Android build is the main
  reproducibility risk.
- No proprietary SDKs are used. Dependencies come from npm and Maven Central;
  every `expo-*` package is MIT. `@expo/vector-icons` bundles icon fonts under
  their own SIL/OFL licences and must be listed in the metadata.
- Google Play services are not required for the current feature set.
- `com.goquiz.app` is the application ID; F-Droid needs a `metadata/*.yml` entry
  and an anti-feature review (network access to your own API is expected).
