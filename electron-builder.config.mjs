// How the finished app and its installer are made. `npm run dist` uses it. `npm run dist -- --check` makes the same app under
// another name and id, so that installing and removing it in a check never meets the app somebody really uses.
import { readFileSync } from 'node:fs';

const appId = /APP_ID = '([\w.]+)'/.exec(readFileSync('src/shared/app-id.ts', 'utf8'))[1];

const check = process.env.BOT_OFFICE_CHECK_BUILD === '1';
const productName = check ? 'Bot Office Check' : 'Bot Office';

/** @type {import('electron-builder').Configuration} */
export default {
  appId: check ? `${appId}.check` : appId,
  productName,
  ...(check && { extraMetadata: { name: 'bot-office-check', productName, version: process.env.BOT_OFFICE_CHECK_VERSION || '1.3.1-beta.1' } }),
  copyright: 'Copyright © 2026 Hoseinkhan1998',
  directories: { output: check ? 'release-check' : 'release', buildResources: 'build' },
  // the extension for Chrome lies beside the app, because Chrome has to read it
  // everything the app needs is bundled into these three folders, so no package goes along
  files: ['out/main/**', 'out/preload/**', 'out/renderer/**', 'package.json', '!node_modules'],
  extraResources: [{ from: 'out/NOTICES.txt', to: 'NOTICES.txt' }, { from: 'out/extension', to: 'extension' }, { from: 'out/desktop', to: 'desktop' }],
  asar: true,
  npmRebuild: false,
  electronLanguages: ['en-US', 'fa'],
  // the finished program is only this app: nobody can run other code with it or look inside with a switch
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    grantFileProtocolExtraPrivileges: false,
  },
  // the installer is not signed by a certificate; the app looks for our own signature instead (src/main/updates)
  win: { verifyUpdateCodeSignature: false, target: [{ target: 'nsis', arch: ['x64'] }], icon: 'build/icon.ico' },
  nsis: {
    oneClick: true,
    perMachine: false,
    runAfterFinish: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: productName,
    deleteAppDataOnUninstall: false,
    // Persian is added in build/installer.nsh
    installerLanguages: ['en_US'],
    multiLanguageInstaller: true,
    installerIcon: 'build/icon.ico',
    uninstallerIcon: 'build/icon.ico',
    artifactName: `${productName.replaceAll(' ', '-')}-Setup-\${version}.\${ext}`,
    // an update loads only the blocks that changed
    differentialPackage: true,
    // only installers for all users need it
    packElevateHelper: false,
  },
  // writes latest.yml beside the installer. Nothing is uploaded: `npm run dist` says so too
  publish: { provider: 'generic', channel: 'latest', url: check ? 'http://127.0.0.1/' : 'https://github.com/Hoseinkhan1998/bot-office-app/releases/latest/download/' },
};
