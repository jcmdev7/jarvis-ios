# J.A.R.V.I.S. iOS App — Installation hors App Store

Ce projet Capacitor enveloppe l'interface web PWA dans une **vraie app iOS native** avec :
- ✅ **Micro continu en arrière-plan** (entitlements `audio` + `voip`)
- ✅ **Notifications push natives** (APNs via ton VPS)
- ✅ **WebSocket temps réel** vers ton serveur `jarvisjc.duckdns.org`
- ✅ **Orbe Three.js 60 fps** + interface complète
- ✅ **Installation sans App Store** via AltStore / TestFlight / Ad Hoc

---

## 🚀 Installation rapide (ton Mac + iPhone)

### Prérequis
- **Mac** avec Xcode 15+ (App Store)
- **iPhone** iOS 16+ connecté en Wi-Fi au même réseau
- **Compte Apple ID** (gratuit suffit pour AltStore 7j, payant 99$/an pour 1 an)

### 1. Build local (sur ton Mac)
```bash
cd /root/jarvis-ios
./build_ios_local.sh Release
```
➡️ Génère `ios/build/ipa/Jarvis-iOS-Release-YYYYMMDD-HHMM.ipa`

### 2. Installation via AltStore (recommandé, gratuit)

**Sur ton iPhone :**
1. Installe **AltStore** : `https://altstore.io` → suis le guide (nécessite Mac/PC pour l'installation initiale)
2. Ouvre AltStore → onglet **Mes apps** → **+** → choisis le fichier `.ipa`

**Sur ton Mac (pour la signature auto) :**
```bash
# Installe altstore-cli
brew install altstore-cli

# Re-signe l'IPA avec ton Apple ID (valide 7 jours, auto-renew via GitHub Action)
altstore sign \
  --apple-id "ton@email.com" \
  --password "mot-de-passe-app-specifique" \
  --output Jarvis-signed.ipa \
  ios/build/ipa/Jarvis-iOS-Release-*.ipa
```
> **Mot de passe app-spécifique** : https://appleid.apple.com → Sécurité → Mots de passe d'app → Créer

### 3. Ouvre l'app sur iPhone
- L'icône **J.A.R.V.I.S.** (ambre/cyan) apparaît
- Première ouverture : autorise **Microphone** + **Notifications** + **Réseau local**
- Saisis ton **Token API Jarvis** → « Activer notifs » → Autoriser
- Dis « Bonjour Jarvis » → conversation continue **même écran verrouillé** 🎉

---

## 🔄 Renouvellement automatique (GitHub Actions)

Le workflow `.github/workflows/build-ios.yml` :
- Build + signe **tous les jours à 3h**
- Dépose l'IPA signée en **artifact GitHub** (30j rétention)
- Optionnel : pousse vers ton **AltServer** auto-hébergé

**Configuration (une fois) :**
1. Push ce dossier `/root/jarvis-ios` vers un repo GitHub privé
2. Settings > Secrets > Actions → ajoute :
   - `APPLE_ID` = ton email Apple ID
   - `APPLE_PASSWORD` = mot de passe app-spécifique
   - `TEAM_ID` = ton Team ID (10 chars, dans Apple Developer > Membership)
   - `ALTSTORE_SERVER` + `ALTSTORE_TOKEN` (optionnel, si AltServer perso)

---

## 📱 Autres méthodes d'installation

| Méthode | Coût | Durée | Public | Complexité |
|---------|------|-------|--------|------------|
| **AltStore (gratuit)** | 0€ | 7j (auto-renew) | Toi + famille | ⭐ Facile |
| **AltStore (payant 99$/an)** | 99$/an | 1 an | Toi + famille | ⭐ Facile |
| **TestFlight** | 99$/an | 90j/build | Jusqu'à 10k testeurs | ⭐⭐ Moyen |
| **Ad Hoc** | 99$/an | 1 an | 100 appareils/an | ⭐⭐ Moyen |
| **Enterprise** | 299$/an | 1 an | Illimité (entreprise) | ⭐⭐⭐ Complexe |

---

## 🛠️ Structure du projet

```
jarvis-ios/
├── www/                    # Assets web (index.html, js/, sw.js, icons, manifest)
├── ios/
│   ├── App/
│   │   ├── App.xcworkspace # Ouvre dans Xcode
│   │   ├── App/
│   │   │   ├── Info.plist  # Entitlements audio/voip/microphone
│   │   │   ├── AppDelegate.swift
│   │   │   └── public/     # Copie de www/ (géré par Capacitor)
│   │   └── Podfile
│   ├── exportOptions.plist # Config export IPA
│   └── build/              # Archives + IPA générés
├── capacitor.config.json
├── package.json
├── build_ios_local.sh      # Script build one-shot
└── .github/workflows/
    └── build-ios.yml       # CI/CD auto-sign AltStore
```

---

## 🔧 Personnalisation

### Changer l'URL du serveur
Dans `www/index.html` → ligne WebSocket :
```javascript
ws=new WebSocket(`wss://jarvisjc.duckdns.org/ws/live/${activeUser}?token=...`)
```
Modifie `jarvisjc.duckdns.org` si ton domaine change.

### Icône / Splash screen
Remplace dans `ios/App/App/Assets.xcassets/` :
- `AppIcon.appiconset/` → icônes 20-1024px
- `LaunchImage.launchimage/` → écrans de démarrage

### Entitlements supplémentaires
`ios/App/App/Info.plist` contient déjà :
```xml
<key>UIBackgroundModes</key>
<array><string>audio</string><string>voip</string></array>
<key>NSMicrophoneUsageDescription</key>
<string>...</string>
<key>NSBluetoothPeripheralUsageDescription</key>
<string>...</string>
<key>NSLocalNetworkUsageDescription</key>
<string>...</string>
```

---

## ❓ Dépannage

| Problème | Solution |
|----------|----------|
| **"Untrusted Developer"** | Réglages > Général > VPN et gestion > Profil développeur > Fais confiance |
| **Micro ne marche pas** | Réglages > J.A.R.V.I.S. > Microphone = Activé |
| **Pas de notif push** | Réglages > Notifications > J.A.R.V.I.S. > Autoriser + Bannière verrouillée |
| **WebSocket échoue** | Vérifie token API + `jarvisjc.duckdns.org` accessible + port 443 |
| **AltStore "Failed to install"** | Re-signe IPA : `altstore sign --apple-id ... --password ...` |
| **Build Xcode échoue** | `cd ios/App && pod deintegrate && pod install` puis retry |

---

## 🎯 Prochaines étapes pour toi

1. **Teste le build local** : `./build_ios_local.sh Release` sur ton Mac
2. **Installe AltStore** sur iPhone + Mac
3. **Re-signe + installe** l'IPA via AltStore
4. **Configure GitHub Actions** pour l'auto-renew (optionnel mais recommandé)
5. **Profite** : Jarvis dans ta poche, micro continu, écran verrouillé 🎉

---

**Besoin d'aide ?** Lance le build, dis-moi où ça coince. Le plus dur (Capacitor + entitlements + CI) est fait. Il ne reste que la compilation Xcode sur ton Mac (nécessaire pour la signature).