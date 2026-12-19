const { test, expect } = require('@playwright/test');
test('programs page lists the catalog requirements', async ({ page }) => {
  await page.goto('/programs/');
  const rows = page.locator('#catalog table.cat tbody tr');
  await expect(rows).toHaveCount(26);
  await expect(page.locator('#catalog table.cat').first().locator('tbody tr')).toHaveCount(23);
  await expect(page.locator('#catalog')).toContainText('CLS1114');
  await expect(page.locator('#catalog')).toContainText('Old Testament Survey');
  await expect(page.locator('body')).not.toContainText('ADV101');
});
