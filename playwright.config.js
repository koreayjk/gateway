const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: 'tests', timeout: 30000,
  webServer: { command: 'python3 -m http.server 4173', url: 'http://localhost:4173/', reuseExistingServer: true },
  use: { baseURL: 'http://localhost:4173', locale: 'ko-KR' },
  projects: [{ name: 'desktop', use: { viewport: { width: 1440, height: 900 } } }, { name: 'mobile', use: { viewport: { width: 390, height: 844 } } }]
});
