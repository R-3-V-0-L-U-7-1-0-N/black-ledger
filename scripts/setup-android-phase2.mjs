#!/usr/bin/env node
/**
 * Black Ledger — Android Phase 2 Setup & Native Branding Sync
 *
 * Safe & idempotent script:
 * 1. Adds Android helper scripts to package.json WITHOUT altering installed dependency versions.
 * 2. Appends Android build-cache & keystore rules to .gitignore (and allows .env.android).
 * 3. When android/ exists (after `npx cap add android`), applies Black Ledger's dark obsidian
 *    (#09090b) window/status/nav theme, copies all density-tuned adaptive icons & dark splash
 *    screens, and verifies applicationId & versionName.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function logOk(msg) {
  console.log(`  [OK] ${msg}`);
}
function logSkip(msg) {
  console.log(`  [--] ${msg}`);
}
function logWarn(msg) {
  console.warn(`  [!!] ${msg}`);
}

// --- Step 1: Merge Android npm scripts into existing package.json ---
function syncPackageScripts() {
  const pkgPath = path.join(ROOT, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.scripts = pkg.scripts || {};

  const desiredScripts = {
    'build:android': 'tsc -b && vite build --mode android',
    'cap:sync': 'npm run build:android && npx cap sync android',
    'cap:open': 'npx cap open android',
    'android:setup': 'node scripts/setup-android-phase2.mjs',
    'android:prepare': 'npm run cap:sync && node scripts/setup-android-phase2.mjs',
  };

  let changed = false;
  for (const [k, v] of Object.entries(desiredScripts)) {
    if (pkg.scripts[k] !== v) {
      pkg.scripts[k] = v;
      changed = true;
    }
  }

  if (changed) {
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
    logOk('Added Android scripts to package.json (all existing dependencies preserved)');
  } else {
    logSkip('package.json Android scripts already up to date');
  }
  return pkg.version || '0.9.0-beta.1';
}

// --- Step 2: Ensure .gitignore protects keystores, Android build caches & keeps .env.android ---
function syncGitignore() {
  const giPath = path.join(ROOT, '.gitignore');
  let content = fs.existsSync(giPath) ? fs.readFileSync(giPath, 'utf8') : '';
  const marker = '# Android / Capacitor build artifacts & signing keys';

  if (content.includes(marker)) {
    logSkip('.gitignore already includes Android rules');
    return;
  }

  const block = [
    '',
    marker,
    '!.env.android',
    'android/.gradle/',
    'android/build/',
    'android/app/build/',
    'android/local.properties',
    'android/.idea/',
    '*.keystore',
    '*.jks',
    '',
  ].join('\n');

  if (!content.endsWith('\n')) content += '\n';
  fs.writeFileSync(giPath, content + block, 'utf8');
  logOk('Updated .gitignore with Android build cache & keystore protections');
}

// --- Step 3: Apply native Black Ledger icons, dark splash & obsidian theme inside android/ ---
function syncAndroidNativeResources(appVersion) {
  const androidDir = path.join(ROOT, 'android');
  const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
  const srcAssetsDir = path.join(ROOT, 'assets', 'android-res');

  if (!fs.existsSync(resDir)) {
    logWarn('android/ directory not found yet. Run `npx cap add android` first, then re-run `npm run android:setup`.');
    return;
  }

  // 3a. Copy mipmap icons (mdpi -> xxxhdpi)
  const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
  let copiedIcons = 0;
  for (const d of densities) {
    const srcDir = path.join(srcAssetsDir, `mipmap-${d}`);
    const dstDir = path.join(resDir, `mipmap-${d}`);
    if (!fs.existsSync(srcDir)) continue;
    fs.mkdirSync(dstDir, { recursive: true });
    for (const fname of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      const s = path.join(srcDir, fname);
      if (fs.existsSync(s)) {
        fs.copyFileSync(s, path.join(dstDir, fname));
        copiedIcons += 1;
      }
    }
  }
  logOk(`Synced ${copiedIcons} native Black Ledger launcher icons across all densities`);

  // 3b. Replace ALL Capacitor default splash.png variants (portrait & landscape) so zero white flash remains
  const portSplash = path.join(srcAssetsDir, 'drawable', 'splash.png');
  const landSplash = path.join(srcAssetsDir, 'drawable-land', 'splash.png');
  let replacedSplashes = 0;

  if (fs.existsSync(portSplash)) {
    const baseDrawable = path.join(resDir, 'drawable');
    fs.mkdirSync(baseDrawable, { recursive: true });
    fs.copyFileSync(portSplash, path.join(baseDrawable, 'splash.png'));
    replacedSplashes += 1;
  }

  for (const entry of fs.readdirSync(resDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('drawable')) continue;
    const targetSplash = path.join(resDir, entry.name, 'splash.png');
    if (fs.existsSync(targetSplash)) {
      const isLand = entry.name.includes('land');
      const sourceFile = isLand && fs.existsSync(landSplash) ? landSplash : portSplash;
      if (fs.existsSync(sourceFile)) {
        fs.copyFileSync(sourceFile, targetSplash);
        replacedSplashes += 1;
      }
    }
  }
  logOk(`Replaced ${replacedSplashes} Android splash drawables with dark #09090b obsidian splash`);

  // 3c. Set adaptive icon background color to #09090b
  const valuesDir = path.join(resDir, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });

  const icBgValuesPath = path.join(valuesDir, 'ic_launcher_background.xml');
  fs.writeFileSync(
    icBgValuesPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#09090B</color>\n</resources>\n`,
    'utf8'
  );

  // If Capacitor generated a vector drawable ic_launcher_background.xml, replace it with solid obsidian
  const icBgDrawablePath = path.join(resDir, 'drawable', 'ic_launcher_background.xml');
  if (fs.existsSync(icBgDrawablePath)) {
    fs.writeFileSync(
      icBgDrawablePath,
      `<?xml version="1.0" encoding="utf-8"?>\n<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">\n    <solid android:color="#09090B" />\n</shape>\n`,
      'utf8'
    );
  }
  logOk('Configured adaptive launcher icon background to #09090B');

  // 3d. Enforce dark obsidian theme in styles.xml (eliminates white flash on cold boot)
  const stylesPath = path.join(valuesDir, 'styles.xml');
  const darkStylesXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>

    <!-- Base application theme (Dark Obsidian #09090B from frame 0) -->
    <style name="AppTheme" parent="Theme.AppCompat.DayNight.DarkActionBar">
        <item name="colorPrimary">#10B981</item>
        <item name="colorPrimaryDark">#09090B</item>
        <item name="colorAccent">#10B981</item>
        <item name="android:windowBackground">#09090B</item>
        <item name="android:statusBarColor">#09090B</item>
        <item name="android:navigationBarColor">#09090B</item>
        <item name="android:windowLightStatusBar">false</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:windowBackground">#09090B</item>
        <item name="android:statusBarColor">#09090B</item>
        <item name="android:navigationBarColor">#09090B</item>
        <item name="android:windowLightStatusBar">false</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
        <item name="android:windowBackground">#09090B</item>
        <item name="android:statusBarColor">#09090B</item>
        <item name="android:navigationBarColor">#09090B</item>
        <item name="android:windowLightStatusBar">false</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
    </style>
</resources>
`;
  fs.writeFileSync(stylesPath, darkStylesXml, 'utf8');
  logOk('Applied dark obsidian #09090B window/status/nav theme in styles.xml');

  // 3e. Verify applicationId & sync versionName in android/app/build.gradle(.kts)
  const gradlePath = fs.existsSync(path.join(androidDir, 'app', 'build.gradle'))
    ? path.join(androidDir, 'app', 'build.gradle')
    : fs.existsSync(path.join(androidDir, 'app', 'build.gradle.kts'))
    ? path.join(androidDir, 'app', 'build.gradle.kts')
    : null;

  if (gradlePath) {
    let gradle = fs.readFileSync(gradlePath, 'utf8');
    if (!gradle.includes('com.revolution.blackledger')) {
      logWarn(`build.gradle does not reference com.revolution.blackledger — check capacitor.config.json!`);
    }
    const updated = gradle.replace(
      /(versionName\s*=?\s*)\x22[^\x22]*\x22/,
      `$1"${appVersion}"`
    );
    if (updated !== gradle) {
      fs.writeFileSync(gradlePath, updated, 'utf8');
      logOk(`Synced Android versionName to "${appVersion}" in ${path.basename(gradlePath)}`);
    } else {
      logSkip(`Android versionName already "${appVersion}"`);
    }
  }

  // 3f. Verify AndroidManifest.xml has INTERNET permission
  const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
  if (fs.existsSync(manifestPath)) {
    const mXml = fs.readFileSync(manifestPath, 'utf8');
    if (mXml.includes('android.permission.INTERNET')) {
      logOk('Verified android.permission.INTERNET in AndroidManifest.xml');
    } else {
      logWarn('INTERNET permission not found in AndroidManifest.xml — add it for Online Multiplayer');
    }
  }

  // 3g. Guarantee FileProvider paths cover cache, internal files & external dirs for Share.share({ files })
  const xmlDir = path.join(resDir, 'xml');
  fs.mkdirSync(xmlDir, { recursive: true });
  const filePathsXml = `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <cache-path name="cache" path="." />
    <files-path name="files" path="." />
    <external-path name="external" path="." />
    <external-files-path name="external_files" path="." />
    <external-cache-path name="external_cache" path="." />
</paths>
`;
  fs.writeFileSync(path.join(xmlDir, 'file_paths.xml'), filePathsXml, 'utf8');
  logOk('Configured FileProvider roots (cache/files/external) in res/xml/file_paths.xml');
}

console.log('\n=== Black Ledger — Android Phase 2 Setup ===');
const version = syncPackageScripts();
syncGitignore();
syncAndroidNativeResources(version);
console.log('=== Done ===\n');
