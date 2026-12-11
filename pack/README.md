# pack — Windows and Android builds of the web apps

Budget, Cards, Tasks and Calc are plain web pages in this repo (`/budget/`, `/cards/`, …).
`pack/` turns each into a Windows installer (Electron) and an Android APK (Capacitor).

- `apps.json` — the apps, their names and the shared version
- `build.js <app>` — makes `work/<app>/`: one offline HTML page (shared `tool.css`/`tool.js`
  inlined, site links opening in the browser), icons, the Electron app and the Capacitor project
- `shell.js` — the Windows window: no network, links open in the normal browser, Save dialog for exports

Release: bump `version` in `apps.json` and the `webapps-v…` links (`apps/i18n.js`, the app pages,
`crimson/renderer/data.js` notes), then push a tag `webapps-vX.Y.Z`.
`.github/workflows/webapps.yml` builds all four for Windows and Android and attaches
`<App>-Setup-X.Y.Z.exe` and `<App>-Android-X.Y.Z.apk` to one release.

Local Windows build: `npm ci && node build.js budget && cd work/budget && npm install && npx electron-builder --win nsis`
(build from a short folder path: NSIS cannot open files with paths over 260 characters).
