import { readFileSync } from 'node:fs';

const packageJson = JSON.parse(readFileSync('./package.json', 'utf8'));

const manifest = {
  manifest_version: 3,
  name: '30Day English - Vocabulary Helper',
  version: packageJson.version,
  description: '快速添加选中的单词到你的 30Day English 词汇本，并自动高亮页面上的词汇',
  permissions: [
    'contextMenus',
    'storage',
    'identity',
    'notifications',
    'scripting',
    'activeTab',
    'alarms',
    'tabs',
  ] as chrome.runtime.ManifestPermissions[],
  host_permissions: [
    'https://day30en.xingsuancn.com/*',
    'http://*/*',
    'https://*/*',
  ],
  background: {
    service_worker: 'background.js',
    type: 'module' as const,
  },
  content_scripts: [
    {
      matches: ['http://*/*', 'https://*/*'],
      js: ['content/all.iife.js'],
      css: ['content.css'],
      run_at: 'document_idle' as const,
      all_frames: false,
    },
  ],
  action: {
    default_popup: 'popup/index.html',
    default_icon: {
      16: 'icon-16.png',
      48: 'icon-48.png',
      128: 'icon-128.png',
    },
  },
  options_page: 'options/index.html',
  icons: {
    16: 'icon-16.png',
    48: 'icon-48.png',
    128: 'icon-128.png',
  },
} as const;

export default manifest;
