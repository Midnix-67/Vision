import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const localAppData = process.env.LOCALAPPDATA || '';
const expected1255 = join(
  localAppData,
  'ms-playwright',
  'chromium_headless_shell-1255',
  'chrome-headless-shell-win64',
  'chrome-headless-shell.exe'
);
const cached1254 = join(
  localAppData,
  'ms-playwright',
  'chromium_headless_shell-1254',
  'chrome-headless-shell-win64',
  'chrome-headless-shell.exe'
);
const cachedChrome1254 = join(localAppData, 'ms-playwright', 'chromium-1254', 'chrome-win64', 'chrome.exe');

const executablePath = existsSync(expected1255)
  ? undefined
  : existsSync(cached1254)
    ? cached1254
    : existsSync(cachedChrome1254)
      ? cachedChrome1254
      : undefined;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:3000',
    headless: true,
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 3000',
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: true,
    timeout: 20_000,
  },
});
