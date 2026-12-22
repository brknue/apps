# pack — desktop and Android builds of the web apps

Budget, Cards, Tasks and Calc are plain web pages in this repo (`/budget/`, `/cards/`, …).
`pack/` turns each into a Windows installer (Electron) and an Android APK (Capacitor).

- `apps.json` — the apps, their names and the shared version
- `build.js <app>` — makes `work/<app>/`: one offline HTML page (shared CSS and
  `tool.js` inlined, the site's menu and search left out, other site links opening in the browser), icons, the Electron app and the Capacitor project
- `shell.js` — the Windows window: no network, links open in the normal browser, Save dialog for exports

Release: bump `version` in `apps.json` and the `webapps-v…` links (`apps/i18n.js`, the app pages,
`crimson/renderer/data.js` notes), then push a tag `webapps-vX.Y.Z`.
`.github/workflows/webapps.yml` builds all four for Windows and Android and attaches
`<App>-Setup-X.Y.Z.exe` and `<App>-Android-X.Y.Z.apk` to one release.
Each APK is signed with a throwaway key, so Android wants the old version uninstalled first, which deletes its data.
What Backup or Export copies there can be pasted into Restore or Import in the new version.

Local Windows build: `npm ci && node build.js budget && cd work/budget && npm install && npx electron-builder --win nsis`
(build from a short folder path: NSIS cannot open files with paths over 260 characters).

## Live News

`news` has a `live` address in `apps.json`: the app opens that page and only bundles `offline.html`, shown when it
can’t be reached. It has its own version, page (`/news/`) and workflow. `MainActivity.java` gives the Android app a working
back button and black system bars; `phone-test.mjs` uses the finished APK in an emulator.

Release: bump the `news` version in `apps.json` and the `news-v…` links (`i18n.js`, `news/index.html`, `news/release-notes.md`),
then push a tag `news-vX.Y.Z`. `.github/workflows/news.yml` builds, tries and publishes the APK and the Windows, macOS and Linux installers.

## Android signing

`sign-apk.sh` signs every APK, CrbPDF's too, with one permanent key, so a new version installs over the old one. The key and its password
are the repository secrets `ANDROID_KEYSTORE` (base64) and `ANDROID_KEYSTORE_PASSWORD`. GitHub never shows them again, so keep a copy:
without it, everyone has to uninstall before the next version. That is also needed once for the releases made before this key:
Budget, Cards, Tasks and Calc 1.1.0, Live News 1.0.0 and CrbPDF 1.0.0.
