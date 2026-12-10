import { expect, type Page, test } from '@playwright/test';

// Spec: https://html.spec.whatwg.org/#dom-showpopover
// The `source` option of `showPopover()` and `togglePopover()` becomes the
// popover invoker, as a button with `popovertarget` does.

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

async function openMenu(page: Page) {
  const menuPopover = page.locator('#menuPopover');
  await page.click('button[popovertarget=menuPopover]');
  await expect(menuPopover).toBeVisible();
  return {
    menuPopover,
    sideMenuPopover: page.locator('#sideMenuPopover'),
    // A button in the menu without `popovertarget`.
    menuItem: page.getByRole('button', { name: 'Item 1', exact: true }),
  };
}

test('showPopover({ source }) uses source to find the ancestor popover', async ({
  page,
}) => {
  const { menuPopover, sideMenuPopover } = await openMenu(page);
  await sideMenuPopover.evaluate((node: HTMLElement) => {
    const source = document.querySelector<HTMLElement>(
      '#menuPopover button[popovertarget=sideMenuPopover]',
    )!;
    node.showPopover({ source });
  });
  await expect(sideMenuPopover).toBeVisible();
  await expect(menuPopover).toBeVisible();
});

test('togglePopover({ source }) uses source to find the ancestor popover', async ({
  page,
}) => {
  const { menuPopover, sideMenuPopover } = await openMenu(page);
  const result = await sideMenuPopover.evaluate((node: HTMLElement) => {
    const source = document.querySelector<HTMLElement>(
      '#menuPopover button[popovertarget=sideMenuPopover]',
    )!;
    return node.togglePopover({ source });
  });
  expect(result).toBe(true);
  await expect(sideMenuPopover).toBeVisible();
  await expect(menuPopover).toBeVisible();
});

test('a source that cannot have aria-expanded finds the ancestor popover but gets no aria-expanded', async ({
  page,
}) => {
  const { menuPopover, sideMenuPopover } = await openMenu(page);
  const values = await sideMenuPopover.evaluate((node: HTMLElement) => {
    const span = document.createElement('span');
    span.textContent = 'Source';
    const input = document.createElement('input');
    input.type = 'text';
    document.querySelector('#menuPopover')!.append(span, input);
    const result = [];
    for (const source of [span, input]) {
      node.showPopover({ source });
      result.push(source.getAttribute('aria-expanded'));
      node.hidePopover();
    }
    node.showPopover({ source: span });
    return result;
  });
  expect(values).toEqual([null, null]);
  await expect(sideMenuPopover).toBeVisible();
  await expect(menuPopover).toBeVisible();
});

test('a source button without popovertarget gets aria-expanded while the popover is open', async ({
  page,
}) => {
  const { sideMenuPopover, menuItem } = await openMenu(page);
  await sideMenuPopover.evaluate((node: HTMLElement) => {
    const source = [
      ...document.querySelectorAll<HTMLElement>('#menuPopover button'),
    ].find((button) => button.textContent === 'Item 1')!;
    node.showPopover({ source });
  });
  await expect(sideMenuPopover).toBeVisible();
  await expect(menuItem).toHaveAttribute('aria-expanded', 'true');
  await sideMenuPopover.evaluate((node: HTMLElement) => node.hidePopover());
  await expect(sideMenuPopover).toBeHidden();
  // The button does not control a popover any more, so it gets its initial
  // value back.
  expect(await menuItem.getAttribute('aria-expanded')).toBeNull();
});

test('a source button that targets a manual popover gets aria-expanded for the auto popover it opened', async ({
  page,
}) => {
  const manualButton = page.locator('button[popovertarget=manualPopover]');
  const defaultPopover = page.locator('#defaultPopover');
  await defaultPopover.evaluate((node: HTMLElement) => {
    const source = document.querySelector<HTMLElement>(
      'button[popovertarget=manualPopover]',
    )!;
    node.showPopover({ source });
  });
  await expect(defaultPopover).toBeVisible();
  await expect(manualButton).toHaveAttribute('aria-expanded', 'true');
  await defaultPopover.evaluate((node: HTMLElement) => node.hidePopover());
  await expect(defaultPopover).toBeHidden();
  expect(await manualButton.getAttribute('aria-expanded')).toBeNull();
});

test('a source button that opens a manual popover gets no aria-expanded', async ({
  page,
}) => {
  const values = await page.evaluate(() => {
    const target = document.createElement('div');
    target.id = 'sourceAutoTarget';
    target.setAttribute('popover', 'auto');
    // The button targets an auto popover and has no aria-expanded.
    const source = document.createElement('button');
    source.setAttribute('popovertarget', 'sourceAutoTarget');
    const manual = document.createElement('div');
    manual.setAttribute('popover', 'manual');
    document.body.append(target, source, manual);
    manual.showPopover({ source });
    const shown = source.getAttribute('aria-expanded');
    manual.hidePopover();
    return [shown, source.getAttribute('aria-expanded')];
  });
  expect(values).toEqual([null, null]);
});

test('a source button keeps aria-expanded for its own open popover', async ({
  page,
}) => {
  const defaultButton = page.locator('button[popovertarget=defaultPopover]');
  const defaultPopover = page.locator('#defaultPopover');
  const manualPopover = page.locator('#manualPopover');
  await defaultButton.click();
  await expect(defaultPopover).toBeVisible();
  await expect(defaultButton).toHaveAttribute('aria-expanded', 'true');
  await manualPopover.evaluate((node: HTMLElement) => {
    const source = document.querySelector<HTMLElement>(
      'button[popovertarget=defaultPopover]',
    )!;
    node.showPopover({ source });
    node.hidePopover();
  });
  await expect(defaultPopover).toBeVisible();
  await expect(defaultButton).toHaveAttribute('aria-expanded', 'true');
});

test('a source button does not keep aria-expanded for its own popover opened by script', async ({
  page,
}) => {
  const values = await page.evaluate(() => {
    const manualButton = document.querySelector<HTMLElement>(
      'button[popovertarget=manualPopover]',
    )!;
    const defaultPopover =
      document.querySelector<HTMLElement>('#defaultPopover')!;
    const manualPopover =
      document.querySelector<HTMLElement>('#manualPopover')!;
    defaultPopover.showPopover({ source: manualButton });
    const shown = manualButton.getAttribute('aria-expanded');
    // The button's own target opens from script, with no invoker.
    manualPopover.showPopover();
    defaultPopover.hidePopover();
    const hidden = manualButton.getAttribute('aria-expanded');
    manualPopover.hidePopover();
    return [shown, hidden, manualButton.getAttribute('aria-expanded')];
  });
  expect(values).toEqual(['true', null, null]);
});

test('a source that is not an element is ignored', async ({ page }) => {
  const { menuPopover, sideMenuPopover } = await openMenu(page);
  await sideMenuPopover.evaluate((node: HTMLElement) => {
    node.showPopover({ source: 'menuPopover' as unknown as HTMLElement });
  });
  await expect(sideMenuPopover).toBeVisible();
  // With no invoker, the side menu is not nested in the menu, so the menu
  // closes.
  await expect(menuPopover).toBeHidden();
});
