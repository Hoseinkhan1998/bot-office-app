// How the finished app and its installer are made. `npm run dist` uses it.
import { readFileSync } from 'node:fs';

const appId = /APP_ID = '([\w.]+)'/.exec(readFileSync('src/shared/app-id.ts', 'utf8'))[1];

/** @type {import('electron-builder').Configuration} */
export default {
  appId,
  productName: 'Bot Office',
  copyright: 'Copyright © 2026 Bot Office',
  directories: { output: 'release', buildResources: 'build' },
  // everything the app needs is bundled into these three folders, so no package goes along
  files: ['out/main/**', 'out/preload/**', 'out/renderer/**', 'package.json', '!node_modules'],
  extraResources: [{ from: 'out/NOTICES.txt', to: 'NOTICES.txt' }],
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
  win: { target: [{ target: 'nsis', arch: ['x64'] }], icon: 'build/icon.ico' },
  nsis: {
    oneClick: true,
    perMachine: false,
    runAfterFinish: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'Bot Office',
    deleteAppDataOnUninstall: false,
    // Persian is added in build/installer.nsh
    installerLanguages: ['en_US'],
    multiLanguageInstaller: true,
    installerIcon: 'build/icon.ico',
    uninstallerIcon: 'build/icon.ico',
    artifactName: 'Bot-Office-Setup-${version}.${ext}',
    differentialPackage: false,
    // only installers for all users need it
    packElevateHelper: false,
  },
  // nothing is uploaded and nothing is looked for on the web
  publish: null,
};
