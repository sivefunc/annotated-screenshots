#!/bin/sh
# Builds the chat twice, without the fix and with it, into builds/. It uses only
# what Xcode and Android's SDK bring: build.sh ios, build.sh android.
set -eu
cd "$(dirname "$0")"
mkdir -p builds

ios() {
  for version in before after; do
    app="builds/$version.app"
    rm -rf "$app" && mkdir -p "$app"
    [ "$version" = after ] && fixed='-D FIXED' || fixed=''
    # shellcheck disable=SC2086
    xcrun -sdk iphonesimulator swiftc $fixed -parse-as-library -O \
      -target "$(uname -m)-apple-ios17.0-simulator" ios/Chat.swift -o "$app/Chat"
    cp ios/Info.plist "$app/"
    codesign --force --sign - "$app"
    echo "$app"
  done
}

android() {
  sdk="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
  tools="$sdk/build-tools/$(ls "$sdk/build-tools" | sort -V | tail -1)"
  platform="$sdk/platforms/$(ls "$sdk/platforms" | sort -V | tail -1)/android.jar"
  key="builds/debug.keystore"
  [ -f "$key" ] || keytool -genkeypair -keystore "$key" -storepass android -keypass android \
    -alias debug -dname CN=Debug -keyalg RSA -validity 10000
  for version in before after; do
    work="builds/android-$version"
    rm -rf "$work" && mkdir -p "$work/classes"
    [ "$version" = after ] && fixed=true || fixed=false
    echo "package com.example.chat; class Version { static final boolean FIXED = $fixed; }" \
      >"$work/Version.java"
    "$tools/aapt2" compile --dir android/res -o "$work/res.zip"
    "$tools/aapt2" link -I "$platform" --manifest android/AndroidManifest.xml \
      --java "$work" -o "$work/chat.apk" "$work/res.zip"
    javac --release 17 -encoding UTF-8 -cp "$platform" -d "$work/classes" \
      android/MainActivity.java "$work/Version.java" "$work/com/example/chat/R.java"
    find "$work/classes" -name '*.class' -exec "$tools/d8" --min-api 26 --lib "$platform" \
      --output "$work" {} +
    (cd "$work" && zip -q chat.apk classes.dex)
    "$tools/zipalign" -f 4 "$work/chat.apk" "$work/aligned.apk"
    "$tools/apksigner" sign --ks "$key" --ks-pass pass:android \
      --out "builds/$version.apk" "$work/aligned.apk"
    rm -rf "$work" "builds/$version.apk.idsig"
    echo "builds/$version.apk"
  done
}

[ $# -gt 0 ] || set -- ios android
for phone in "$@"; do "$phone"; done
