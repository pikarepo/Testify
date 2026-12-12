const { withAppBuildGradle } = require('expo/config-plugins');

const SIGNING_ENV = [
  'ANDROID_KEYSTORE_PATH',
  'ANDROID_KEYSTORE_PASSWORD',
  'ANDROID_KEY_ALIAS',
  'ANDROID_KEY_PASSWORD',
];

function hasReleaseSigning() {
  return SIGNING_ENV.every((name) => Boolean(process.env[name]?.trim()));
}

function injectReleaseSigning(gradle) {
  // Keep the generated debug config; add a release config that reads the
  // keystore from the environment so no secret is written into the project.
  return gradle.replace(
    /signingConfigs\s*\{/,
    `signingConfigs {
        release {
            def releaseKeystore = System.getenv("ANDROID_KEYSTORE_PATH")
            if (releaseKeystore) {
                storeFile file(releaseKeystore)
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }`,
  );
}

function useReleaseSigningForReleaseBuildType(gradle) {
  const buildTypes = gradle.indexOf('buildTypes');
  const release = buildTypes === -1 ? -1 : gradle.indexOf('release {', buildTypes);
  if (release === -1) {
    throw new Error('[android-signing] Could not find the release build type in build.gradle.');
  }
  const head = gradle.slice(0, release);
  const tail = gradle
    .slice(release)
    .replace('signingConfig signingConfigs.debug', 'signingConfig signingConfigs.release');
  return head + tail;
}

/**
 * Persistent Android release signing.
 *
 * `expo prebuild` regenerates android/, so the stock template signs every
 * release APK with the runner's throwaway debug key. Android then treats each
 * build as a different app: updates require uninstalling the old one (losing
 * its data), and Play Protect flags the debug certificate. This plugin makes
 * prebuild write a release signing config that reads a stable keystore from
 * the environment (CI secrets / a local export) and applies
 * ANDROID_VERSION_CODE so an update always has a higher code.
 *
 * Without the signing env vars the project still builds for local development,
 * but the APK stays debug-signed; the build logs a warning instead of silently
 * producing another non-updatable artifact.
 */
function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('[android-signing] Expected a Groovy app/build.gradle.');
    }

    let gradle = cfg.modResults.contents;

    const versionCode = (
      process.env.ANDROID_VERSION_CODE?.trim() || String(config.android?.versionCode ?? 1)
    ).trim();
    if (!/^\d+$/.test(versionCode)) {
      throw new Error(
        `[android-signing] ANDROID_VERSION_CODE must be a positive integer, got "${versionCode}".`,
      );
    }
    if (!/versionCode\s+\d+/.test(gradle)) {
      throw new Error('[android-signing] Could not find versionCode in build.gradle.');
    }
    gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);

    if (hasReleaseSigning()) {
      // biome-ignore lint/correctness/useHookAtTopLevel: Expo-style helper name, not a React hook; intentionally conditional on signing env.
      gradle = useReleaseSigningForReleaseBuildType(injectReleaseSigning(gradle));
    } else {
      console.warn(
        '[android-signing] Release signing env vars are incomplete; release APKs will use the ' +
          'debug keystore and cannot be installed as updates. Set ANDROID_KEYSTORE_PATH, ' +
          'ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD.',
      );
    }

    cfg.modResults.contents = gradle;
    return cfg;
  });
}

module.exports = withAndroidReleaseSigning;
