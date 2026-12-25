import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('popover emits beforetoggle before showing', async ({ page }) => {
  const testPopover = (await page.locator('#test-popover')).nth(0);
  await expect(
    await testPopover.evaluate((node) => {
      let states = [];
      node.addEventListener('beforetoggle', (e) => {
        states = [e.oldState, e.newState];
      });
      node.showPopover();
      return states;
    }),
  ).toStrictEqual(['closed', 'open']);
  await expect(testPopover).toBeVisible();
});

test('popover showPopover can be prevented by cancelling beforetoggle', async ({
  page,
}) => {
  const testPopover = (await page.locator('#test-popover')).nth(0);
  await expect(
    await testPopover.evaluate((node) => {
      let states = [];
      node.addEventListener('beforetoggle', (e) => {
        states = [e.oldState, e.newState];
        e.preventDefault();
      });
      node.showPopover();
      return states;
    }),
  ).toStrictEqual(['closed', 'open']);
  await expect(testPopover).toBeHidden();
});

test('popover emits beforetoggle before closing', async ({ page }) => {
  const testPopover = (await page.locator('#test-popover')).nth(0);
  await expect(
    await testPopover.evaluate((node) => node.showPopover()),
  ).toBeUndefined();
  await expect(testPopover).toBeVisible();
  await expect(
    await testPopover.evaluate((node) => {
      let states = [];
      node.addEventListener('beforetoggle', (e) => {
        states = [e.oldState, e.newState];
      });
      node.hidePopover();
      return states;
    }),
  ).toStrictEqual(['open', 'closed']);
  await expect(testPopover).toBeHidden();
});

test('popover hidePopover cannot be prevented by cancelling beforetoggle', async ({
  page,
}) => {
  const testPopover = (await page.locator('#test-popover')).nth(0);
  await expect(
    await testPopover.evaluate((node) => node.showPopover()),
  ).toBeUndefined();
  await expect(testPopover).toBeVisible();
  await expect(
    await testPopover.evaluate((node) => {
      let states = [];
      node.addEventListener('beforetoggle', (e) => {
        states = [e.oldState, e.newState];
        e.preventDefault();
      });
      node.hidePopover();
      return states;
    }),
  ).toStrictEqual(['open', 'closed']);
  await expect(testPopover).toBeHidden();
});

test('popover merges toggle events that are still pending', async ({
  page,
}) => {
  const testPopover = (await page.locator('#test-popover')).nth(0);
  const events = await testPopover.evaluate(async (node) => {
    let states = [];
    node.addEventListener('toggle', (e) => {
      states.push([e.oldState, e.newState]);
    });
    const flush = async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const result = states;
      states = [];
      return result;
    };

    node.showPopover();
    node.hidePopover();
    const showHide = await flush();

    node.showPopover();
    node.hidePopover();
    node.showPopover();
    const showHideShow = await flush();

    node.hidePopover();
    const hide = await flush();
    return { showHide, showHideShow, hide };
  });
  expect(events).toStrictEqual({
    showHide: [['closed', 'closed']],
    showHideShow: [['closed', 'open']],
    hide: [['open', 'closed']],
  });
});

test('popover hidden by a toggle listener emits its own toggle event', async ({
  page,
}) => {
  const testPopover = (await page.locator('#test-popover')).nth(0);
  const events = await testPopover.evaluate(async (node) => {
    const states = [];
    node.addEventListener('toggle', (e) => {
      states.push([e.oldState, e.newState]);
      if (e.newState === 'open') node.hidePopover();
    });
    node.showPopover();
    await new Promise((resolve) => setTimeout(resolve, 50));
    return states;
  });
  expect(events).toStrictEqual([
    ['closed', 'open'],
    ['open', 'closed'],
  ]);
});
