import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('click dismisses all auto popovers', async ({ page }) => {
  const testPopover = (await page.locator('#test-popover')).nth(0);
  await expect(
    await testPopover.evaluate((node) => node.showPopover()),
  ).toBeUndefined();
  await expect(testPopover).toBeVisible();
  const testPopover2 = (await page.locator('#test-popover-2')).nth(0);
  await expect(testPopover2).toBeHidden();
  const showHidePopover = (await page.locator('#showHidePopover')).nth(0);
  await expect(showHidePopover).toBeHidden();
  const manualPopover = (await page.locator('#manualPopover')).nth(0);
  await expect(manualPopover).toBeHidden();
  const shadowedPopover = (await page.locator('#shadowedPopover')).nth(0);
  await expect(shadowedPopover).toBeHidden();
  const shadowedNestedPopover = (
    await page.locator('#shadowedNestedPopover')
  ).nth(0);
  await expect(shadowedNestedPopover).toBeHidden();

  await page.click('h1');
  await expect(testPopover).toBeHidden();
  await expect(testPopover2).toBeHidden();
  await expect(showHidePopover).toBeHidden();
  await expect(manualPopover).toBeHidden();
});

test('click inside manual popover dismisses other auto popovers', async ({
  page,
}) => {
  const defaultPopover = (await page.locator('#defaultPopover')).nth(0);
  await expect(defaultPopover).toBeHidden();
  await expect(
    await defaultPopover.evaluate((node) => node.showPopover()),
  ).toBeUndefined();
  await expect(defaultPopover).toBeVisible();
  const showHidePopover = (await page.locator('#showHidePopover')).nth(0);
  await expect(
    await showHidePopover.evaluate((node) => node.showPopover()),
  ).toBeUndefined();
  await expect(showHidePopover).toBeVisible();
  const manualPopover = (await page.locator('#manualPopover')).nth(0);
  await expect(
    await manualPopover.evaluate((node) => node.showPopover()),
  ).toBeUndefined();
  await expect(manualPopover).toBeVisible();

  await page.click('#showHidePopover');
  await expect(defaultPopover).toBeHidden();
  await expect(showHidePopover).toBeVisible();
  await expect(manualPopover).toBeVisible();
});

test('click inside auto popover does not dismiss itself', async ({ page }) => {
  const testPopover = (await page.locator('#test-popover')).nth(0);
  await expect(
    await testPopover.evaluate((node) => node.showPopover()),
  ).toBeUndefined();
  await expect(testPopover).toBeVisible();

  await testPopover.evaluate((node) => node.click());
  await expect(testPopover).toBeVisible();
});

test('showing an auto popover should close all other auto popovers', async ({
  page,
}) => {
  const singleActionShowPopover = (
    await page.locator('#singleActionShowPopover')
  ).nth(0);
  const testPopover = (await page.locator('#test-popover')).nth(0);
  await expect(
    await singleActionShowPopover.evaluate((node) => node.showPopover()),
  ).toBeUndefined();
  await expect(singleActionShowPopover).toBeVisible();
  await expect(testPopover).toBeHidden();
  await expect(
    await testPopover.evaluate((node) => node.showPopover()),
  ).toBeUndefined();
  await expect(testPopover).toBeVisible();
  await expect(singleActionShowPopover).toBeHidden();
});

test('pressing Escape dismisses auto popovers', async ({ page }) => {
  const testPopover = (await page.locator('#test-popover')).nth(0);
  await expect(
    await testPopover.evaluate((node) => node.showPopover()),
  ).toBeUndefined();
  await expect(testPopover).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(testPopover).toBeHidden();
});

test('pressing Escape dismisses one nested auto popover at a time', async ({
  page,
}) => {
  const menu = page.locator('#menuPopover');
  const submenu = page.locator('#nestedPopover');

  await page.locator('button[popovertarget=menuPopover]').click();
  await menu.locator('button[popovertarget=nestedPopover]').click();
  await expect(submenu).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(submenu).toBeHidden();
  await expect(menu).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test('pressing Escape dismisses a hint before the open auto popover', async ({
  page,
}) => {
  const auto = page.locator('#autoPopover');
  const hint = page.locator('#hintPopover');

  await auto.evaluate((node) => node.showPopover());
  await hint.evaluate((node) => node.showPopover());
  await expect(auto).toBeVisible();
  await expect(hint).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(hint).toBeHidden();
  await expect(auto).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(auto).toBeHidden();
});

test('pressing Escape focused in popover dismisses auto popovers', async ({
  page,
}) => {
  const singleActionShowPopover = (
    await page.locator('#singleActionShowPopover')
  ).nth(0);
  await expect(
    await singleActionShowPopover.evaluate((node) => node.showPopover()),
  ).toBeUndefined();
  await expect(singleActionShowPopover).toBeVisible();
  await page.locator('#singleActionShowPopover a[href]').focus();

  await page.keyboard.press('Escape');

  await expect(singleActionShowPopover).toBeHidden();
});

test('click inside auto popover with a slotted element does not dismiss itself', async ({
  page,
}) => {
  const testPopover = (await page.locator('#shadowedPopoverWithSlot')).nth(0);
  await expect(
    await testPopover.evaluate((node) => node.showPopover()),
  ).toBeUndefined();
  await expect(testPopover).toBeVisible();

  const slottedText = (await page.locator('#shadowHostWithSlot span')).nth(0);
  await slottedText.evaluate((node) => node.click());
  await expect(testPopover).toBeVisible();
});
