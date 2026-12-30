#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export MACOSX_DEPLOYMENT_TARGET=12.0
out="$PWD/desktop/src-tauri/target/release"
app="$out/bundle/macos/TokGod.app"
mkdir -p "$out" "$out/bundle/macos"
staging=$(mktemp -d "$out/native.XXXXXXXX")
trap 'rm -rf "$staging"' EXIT
contents="$staging/TokGod.app/Contents"
mkdir -p "$contents"/{MacOS,Resources}
config=desktop/src-tauri/tauri.conf.json
version=$(plutil -extract version raw "$config")
id=$(plutil -extract identifier raw "$config")
plutil -extract plugins.updater.pubkey raw "$config" | base64 -D >"$contents/Resources/updater.pub"
cp -R desktop/public/scenes desktop/public/pets desktop/assets/icons LICENSE THIRD_PARTY_NOTICES.md Bun-LICENSE.md desktop/src-tauri/icons/icon.icns "$contents/Resources/"
bun scripts/build-annual.ts "$contents/Resources/annual.html"
bun -e 'import {book} from "./desktop/src/phraseBook.ts"; console.log(JSON.stringify(book))' >"$contents/Resources/phrases.json"
sed -e "s/VERSION_NUMBER/$version/g" -e "s/BUNDLE_ID/$id/g" macos/Info.plist >"$contents/Info.plist"
plutil -lint "$contents/Info.plist"
cargo build --manifest-path macos/verify/Cargo.toml --target-dir "$PWD/target/native" --locked --release
cp target/native/release/tokgod-verify "$contents/MacOS/"
bun build --compile src/desktop.ts --outfile "$out/tokgod-engine"
cp "$out/tokgod-engine" "$contents/MacOS/"
# The status item must not link WebKit. Only the disposable dashboard supports the annual view.
compile=(xcrun swiftc -swift-version 5 -Osize -whole-module-optimization -target arm64-apple-macos12.0 -module-cache-path "$PWD/target/swift-cache" macos/*.swift)
"${compile[@]}" -o "$contents/MacOS/tokgod-desktop"
"${compile[@]}" -D DASHBOARD -o "$contents/MacOS/tokgod-dashboard"
for binary in "$contents"/MacOS/*; do codesign -fs - "$binary"; done
codesign -fs - "$staging/TokGod.app"
codesign --verify --deep --strict "$staging/TokGod.app"
if [[ -d "$app" ]]; then mv "$app" "$staging/old.app"; fi
mv "$staging/TokGod.app" "$app"
