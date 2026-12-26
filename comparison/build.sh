#!/bin/bash
# Builds the release APK of one app the way its own tools do: build.sh <gradle|ionic|react-native> <out dir>
# `gradle` is the SDK app, the Compose app and the driver.
set -euo pipefail
mkdir -p "$2"
out=$(cd "$2" && pwd)
cd "$(dirname "$0")"
case $1 in
gradle)
  (cd .. && npm ci --prefer-offline --no-audit --no-fund >/dev/null &&
    npx vite build comparison/sdk --config comparison/sdk/vite.config.ts --outDir dist/sdk --logLevel warn &&
    VITE_ALL_ROWS=1 npx vite build comparison/sdk --config comparison/sdk/vite.config.ts --outDir dist/sdk-list --logLevel warn)
  ../android/gradlew -p android --quiet :sdk:assembleRelease :compose:assembleRelease :driver:assembleRelease
  for app in sdk compose driver; do cp android/$app/build/outputs/apk/release/$app-release.apk "$out/$app.apk"; done
  ../android/gradlew -p android --quiet :sdk:assembleRelease -Pvariant=sdk-list
  cp android/sdk/build/outputs/apk/release/sdk-release.apk "$out/sdk-list.apk"
  ;;
ionic)
  cd ionic
  npm ci --no-audit --no-fund >/dev/null
  npx vite build --logLevel warn
  # The project Capacitor generates, signed with the debug key.
  rm -rf android
  npx cap add android
  sed -i 's/^\( *\)minifyEnabled true/&\n\1signingConfig signingConfigs.debug/' android/app/build.gradle
  cd android && ./gradlew --quiet assembleRelease
  cp app/build/outputs/apk/release/app-release.apk "$out/ionic.apk"
  ;;
react-native)
  cd react-native
  npm ci --no-audit --no-fund >/dev/null
  # The template React Native projects start from, with the shrinker on.
  rm -rf android
  cp -R node_modules/@react-native-community/template/template/android android
  sed -i 's/enableProguardInReleaseBuilds = false/enableProguardInReleaseBuilds = true/' android/app/build.gradle
  cd android && ./gradlew --quiet assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64
  cp app/build/outputs/apk/release/app-release.apk "$out/react-native.apk"
  ;;
esac
