#!/usr/bin/env node

import { readFileSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Read package.json
const packageJson = JSON.parse(
  readFileSync(resolve(__dirname, '../package.json'), 'utf-8')
);

// Import manifest config
const manifestModule = await import('../chrome-extension/manifest.ts');
const manifest = manifestModule.default;

// Replace version with package.json version
const manifestWithVersion = {
  ...manifest,
  version: packageJson.version,
};

// Write manifest.json to dist folder
const distPath = resolve(__dirname, '../dist');
const manifestPath = resolve(distPath, 'manifest.json');

writeFileSync(manifestPath, JSON.stringify(manifestWithVersion, null, 2), 'utf-8');

console.log('✅ manifest.json generated successfully');
