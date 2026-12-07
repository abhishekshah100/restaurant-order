import type { Page } from '@playwright/test';
import { expect, scan, test } from './helpers';

/**
 * The menu home draws its first sections at once and the rest just after (MenuHome ›
 * useAllSections), so a phone doesn't freeze drawing every dish. These check what depends on
 * every section being there: links to a section, the section tabs, and Back from a dish.
 * Runs at a mobile (390px) and a desktop (1280px) viewport — see playwright.config.ts.
 */

const LAST = 'beverages';
const sections = (page: Page) => page.locator('main section[id]');
/** Where a section's top is in the window (0: at the very top). */
const sectionTop = (page: Page, id: string) =>
  page.locator(`main section#${id}`).evaluate((el) => el.getBoundingClientRect().top);
/** A section is in view: its top near the top of the window (under the sticky header and tabs). */
async function expectAtSection(page: Page, id: string) {
  await expect.poll(() => sectionTop(page, id)).toBeGreaterThan(-40);
  await expect.poll(() => sectionTop(page, id)).toBeLessThan(260);
}

test.beforeEach(async ({ page }) => {
  await scan(page, 'table=7');
});

test('every category is drawn on the menu home', async ({ page }) => {
  await page.goto('/menu/');
  // Chef's picks and the seven categories of the demo menu.
  await expect(sections(page)).toHaveCount(8);
  await expect(page.locator(`main section#${LAST}`)).toBeAttached();
});

test('a link to a section opens the menu at that section', async ({ page }) => {
  await page.goto(`/menu/#${LAST}`);
  await expectAtSection(page, LAST);
});

test('tapping a section as soon as the menu shows jumps to it', async ({ page }) => {
  await page.goto('/menu/');
  // The mobile tabs or the desktop sidebar, whichever this viewport shows.
  await page.locator(`a[href="#${LAST}"]:visible`).first().click();
  await expectAtSection(page, LAST);
});

test('Back from a dish in the last section returns to the same place', async ({ page }) => {
  await page.goto('/menu/');
  await expect(sections(page)).toHaveCount(8);
  const dish = page.locator(`main section#${LAST} a[href*="dish"]`).first();
  await dish.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(1000);
  await dish.click();
  await page.waitForURL(/\/dish\//);
  await page.goBack();
  await expect(sections(page)).toHaveCount(8);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);
});
