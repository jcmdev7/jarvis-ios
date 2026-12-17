#!/bin/bash
# build_ios_local.sh - Build IPA localement sur ton Mac
# Usage: ./build_ios_local.sh [debug|release]

set -e

CONFIGURATION="${1:-Release}"
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
IOS_DIR="$PROJECT_DIR/ios"
BUILD_DIR="$IOS_DIR/build"
IPA_DIR="$BUILD_DIR/ipa"

echo "🔨 Building J.A.R.V.I.S. iOS ($CONFIGURATION)..."

# 1. Sync Capacitor
echo "📦 Syncing Capacitor..."
cd "$PROJECT_DIR"
npx cap sync ios

# 2. Install pods
echo "📦 Installing CocoaPods..."
cd "$IOS_DIR/App"
pod install

# 3. Clean build directory
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR"

# 4. Archive
echo "🏗️  Archiving..."
xcodebuild -workspace App.xcworkspace \
  -scheme App \
  -configuration "$CONFIGURATION" \
  -archivePath "$BUILD_DIR/App.xcarchive" \
  -quiet \
  clean archive \
  CODE_SIGN_STYLE=Automatic

# 5. Export IPA
echo "📦 Exporting IPA..."
xcodebuild -exportArchive \
  -archivePath "$BUILD_DIR/App.xcarchive" \
  -exportPath "$IPA_DIR" \
  -exportOptionsPlist "$IOS_DIR/exportOptions.plist" \
  -quiet

# 6. Find and rename IPA
IPA_PATH=$(find "$IPA_DIR" -name "*.ipa" | head -1)
if [ -z "$IPA_PATH" ]; then
  echo "❌ No IPA found!"
  exit 1
fi

FINAL_IPA="$IPA_DIR/Jarvis-iOS-$CONFIGURATION-$(date +%Y%m%d-%H%M).ipa"
mv "$IPA_PATH" "$FINAL_IPA"

echo "✅ Done! IPA: $FINAL_IPA"
echo ""
echo "📱 Pour installer via AltStore :"
echo "   1. Ouvre AltStore sur ton iPhone"
echo "   2. Onglet 'Mes apps' → '+' → choisis $FINAL_IPA"
echo "   3. Entre ton Apple ID quand demandé"
echo ""
echo "🔄 Re-signer (Apple ID gratuit = 7 jours) :"
echo "   altstore sign --apple-id TON_EMAIL --password MOT_DE_PASSE_APP --output Jarvis-signed.ipa $FINAL_IPA"
