import { expect, type Page, test } from '@playwright/test';

type Mode = 'open' | 'closed';

// Locators can't look into closed roots, so the tests keep the elements on
// `window` and click at coordinates.
declare global {
  interface Window {
    inRoot: Record<'button' | 'popover' | 'nested' | 'outside', HTMLElement>;
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

// Builds one shadow root inside another for each mode, with the popovers in the
// innermost one.
const setup = (page: Page, modes: Mode[]) =>
  page.evaluate((modes) => {
    let parent: HTMLElement | ShadowRoot = document.body;
    for (const mode of modes) {
      const host = document.createElement('div');
      parent.prepend(host);
      parent = host.attachShadow({ mode });
    }
    const content = document.createElement('div');
    content.innerHTML = `
      <button id="button" popovertarget="popover"><b>Toggle</b></button>
      <p id="outside">Outside</p>
      <div id="popover" popover style="inset: 200px auto auto 0">
        Popover
        <div id="nested" popover style="inset: 300px auto auto 0">Nested</div>
      </div>`;
    parent.append(content);
    const get = (id: string) => content.querySelector(`#${id}`) as HTMLElement;
    window.inRoot = {
      button: get('button'),
      popover: get('popover'),
      nested: get('nested'),
      outside: get('outside'),
    };
    window.scrollTo(0, 0);
  }, modes);

const click = async (page: Page, name: keyof Window['inRoot']) => {
  const { x, y } = await page.evaluate((name) => {
    const box = window.inRoot[name].getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }, name);
  await page.mouse.click(x, y);
};

const isOpen = (page: Page, name: keyof Window['inRoot']) =>
  page.evaluate((name) => window.inRoot[name].matches(':popover-open'), name);

for (const modes of [
  ['closed'],
  ['open', 'closed'],
  ['closed', 'open'],
  ['closed', 'closed'],
] as Mode[][]) {
  const name = modes.join(' > ');

  test(`popovertarget button toggles in ${name} root`, async ({ page }) => {
    await setup(page, modes);
    await click(page, 'button');
    expect(await isOpen(page, 'popover')).toBe(true);
    await click(page, 'button');
    expect(await isOpen(page, 'popover')).toBe(false);
  });

  test(`light dismiss sees the clicked element in ${name} root`, async ({
    page,
  }) => {
    await setup(page, modes);
    await page.evaluate(() => {
      window.inRoot.popover.showPopover();
      window.inRoot.nested.showPopover();
    });
    await click(page, 'nested');
    expect(await isOpen(page, 'popover')).toBe(true);
    expect(await isOpen(page, 'nested')).toBe(true);
    await click(page, 'popover');
    expect(await isOpen(page, 'popover')).toBe(true);
    expect(await isOpen(page, 'nested')).toBe(false);
    await click(page, 'outside');
    expect(await isOpen(page, 'popover')).toBe(false);
  });
}

test('Escape closes one popover at a time in closed root', async ({ page }) => {
  await setup(page, ['closed']);
  await page.evaluate(() => {
    window.inRoot.popover.showPopover();
    window.inRoot.nested.showPopover();
  });
  await page.keyboard.press('Escape');
  expect(await isOpen(page, 'nested')).toBe(false);
  expect(await isOpen(page, 'popover')).toBe(true);
});

test('closed root in a button does not hide the button', async ({ page }) => {
  await page.evaluate(() => {
    const button = document.createElement('button');
    button.id = 'hostButton';
    button.setAttribute('popovertarget', 'defaultPopover');
    const label = document.createElement('span');
    label.attachShadow({ mode: 'closed' }).innerHTML = '<b>Toggle</b>';
    button.append(label);
    document.body.prepend(button);
  });
  await page.click('#hostButton');
  await expect(page.locator('#defaultPopover')).toBeVisible();
});
