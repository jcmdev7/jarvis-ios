#!/bin/bash
# sync_web_assets.sh - Synchronise les assets web depuis le VPS vers le projet iOS
# Usage: ./sync_web_assets.sh

set -e

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
WWW_DIR="$PROJECT_DIR/www"
VPS_WEB_DIR="/var/www/jarvis-web"

echo "🔄 Syncing web assets from $VPS_WEB_DIR to $WWW_DIR..."

# Copie les fichiers principaux
cp "$VPS_WEB_DIR/index.html" "$WWW_DIR/"
cp "$VPS_WEB_DIR/manifest.json" "$WWW_DIR/"
cp "$VPS_WEB_DIR/sw.js" "$WWW_DIR/"
cp "$VPS_WEB_DIR/icon-192.png" "$WWW_DIR/"
cp "$VPS_WEB_DIR/icon-512.png" "$WWW_DIR/"

# Copie le dossier js/
rm -rf "$WWW_DIR/js"
cp -r "$VPS_WEB_DIR/js" "$WWW_DIR/"

echo "✅ Web assets synced!"

# Optionnel: sync Capacitor
if [ "$1" == "--cap-sync" ]; then
  echo "📦 Running cap sync ios..."
  cd "$PROJECT_DIR"
  npx cap sync ios
  echo "✅ Capacitor synced!"
fi
