'use strict';
// Packages Crimson.exe (Windows x64) and locks the Electron binary down with fuses:
// no use as a plain Node runtime, no NODE_OPTIONS / --inspect, loads only its own
// integrity-checked app.asar, encrypted cookie store.
const path = require('path');
const { packager } = require('@electron/packager');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');

(async () => {
  const root = path.join(__dirname, '..');
  const [outDir] = await packager({
    dir: root,
    name: 'Crimson',
    platform: 'win32',
    arch: 'x64',
    out: path.join(root, 'dist'),
    overwrite: true,
    asar: true,
    icon: path.join(__dirname, 'icon.ico'),
    ignore: [/^\/dist/, /^\/test/, /^\/build\/build\.js$/, /^\/README\.md$/, /^\/\.gitignore$/],
    win32metadata: { CompanyName: 'CRB', FileDescription: 'Crimson', ProductName: 'Crimson' },
  });
  await flipFuses(path.join(outDir, 'Crimson.exe'), {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.EnableCookieEncryption]: true,
  });
  console.log('Built and hardened:', outDir);
})().catch((e) => { console.error(e); process.exit(1); });
