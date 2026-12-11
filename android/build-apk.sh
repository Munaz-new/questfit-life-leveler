#!/usr/bin/env bash
# Run npm run build first. Use the same signing key for each Android update.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_JAR:?Path to the Android platform android.jar}"
: "${SIGNING_KEY:?Path to the release keystore}"
: "${SIGNING_PASSWORD_FILE:?Path to the keystore password file}"
tmp=$(mktemp -d)
mkdir -p "$tmp"/{classes,dex,web}
# Render the launch document from the same build as the bundled client modules.
PORT=0 HOST=127.0.0.1 node .output/server/index.mjs >"$tmp/server.log" 2>&1 &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true; rm -rf "$tmp"' EXIT
for attempt in {1..100}; do
    url=$(grep -oE 'http://127\.0\.0\.1:[0-9]+' "$tmp/server.log" | head -1 || true)
    [[ -n "$url" ]] && break
    sleep 0.1
done
curl -fsS "${url:?Local build server did not start}/" -o "$tmp/web/launch.html"
# Auth has its own server markup. All private routes share the client-only layout.
curl -fsS "$url/auth" -o "$tmp/web/auth.html"
curl -fsS "$url/home" -o "$tmp/web/app.html"
cp -R .output/public/assets "$tmp/web/"
cp -R public/gymmane "$tmp/web/"
cp -R public/gym-client "$tmp/web/"
cp -R public/vision "$tmp/web/"
cp public/manifest.webmanifest public/icon-{192,512}.png "$tmp/web/"
find "$tmp/web/gym-client" -name '*.symbols' -delete
aapt2 compile --dir android/res -o "$tmp/resources.zip"
aapt2 link -I "$ANDROID_JAR" --manifest android/AndroidManifest.xml -A "$tmp/web" -o "$tmp/base.apk" "$tmp/resources.zip"
javac --release 8 -classpath "$ANDROID_JAR" -d "$tmp/classes" android/src/app/questfit/mobile/QuestFitActivity.java
jar cf "$tmp/classes.jar" -C "$tmp/classes" .
d8 --min-api 24 --lib "$ANDROID_JAR" --output "$tmp/dex" "$tmp/classes.jar"
(cd "$tmp/dex" && zip -q "$tmp/base.apk" classes.dex)
zipalign -f 4 "$tmp/base.apk" "$tmp/aligned.apk"
apk=downloads/QuestFit-1.41.apk
apksigner sign --v4-signing-enabled false --ks "$SIGNING_KEY" --ks-pass "file:$SIGNING_PASSWORD_FILE" --out "$apk" "$tmp/aligned.apk"
apksigner verify "$apk"
