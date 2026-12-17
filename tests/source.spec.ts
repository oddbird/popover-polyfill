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

// Spec: https://html.spec.whatwg.org/#the-toggleevent-interface
// `beforetoggle` and `toggle` events carry the element that started the toggle
// as `source`.
test.describe('ToggleEvent source', () => {
  async function recordEvents(page: Page, id: string) {
    await page.evaluate((id) => {
      const popover = document.getElementById(id)!;
      const log: string[] = [];
      (window as unknown as { toggleLog: string[] }).toggleLog = log;
      const record = (event: Event) => {
        const { newState, source } = event as ToggleEvent & {
          source: Element | null;
        };
        log.push(
          `${event.type}:${newState}:${source === null ? 'null' : source === undefined ? 'undefined' : source.id || source.localName}`,
        );
      };
      popover.addEventListener('beforetoggle', record);
      popover.addEventListener('toggle', record);
    }, id);
    return () =>
      page.evaluate(
        () => (window as unknown as { toggleLog: string[] }).toggleLog,
      );
  }

  test('a popovertarget button is the source for show and hide', async ({
    page,
  }) => {
    const log = await recordEvents(page, 'defaultPopover');
    await page.evaluate(() => {
      document.querySelector('button[popovertarget=defaultPopover]')!.id =
        'defaultButton';
    });
    await page.click('button[popovertarget=defaultPopover]');
    await expect(page.locator('#defaultPopover')).toBeVisible();
    await expect.poll(log).toHaveLength(2);
    await page.click('button[popovertarget=defaultPopover]');
    await expect(page.locator('#defaultPopover')).toBeHidden();
    await expect
      .poll(log)
      .toEqual([
        'beforetoggle:open:defaultButton',
        'toggle:open:defaultButton',
        'beforetoggle:closed:defaultButton',
        'toggle:closed:defaultButton',
      ]);
  });

  test('showPopover({ source }) sets source, and hidePopover() sets null', async ({
    page,
  }) => {
    const log = await recordEvents(page, 'defaultPopover');
    await page.evaluate(() => {
      const popover = document.getElementById('defaultPopover')!;
      const source = document.createElement('span');
      source.id = 'spanSource';
      document.body.append(source);
      popover.showPopover({ source });
    });
    await expect.poll(log).toHaveLength(2);
    await page.evaluate(() =>
      document.getElementById('defaultPopover')!.hidePopover(),
    );
    await expect
      .poll(log)
      .toEqual([
        'beforetoggle:open:spanSource',
        'toggle:open:spanSource',
        'beforetoggle:closed:null',
        'toggle:closed:null',
      ]);
  });

  test('togglePopover({ source }) sets source when it shows, and null when it hides', async ({
    page,
  }) => {
    const log = await recordEvents(page, 'defaultPopover');
    await page.evaluate(() => {
      const popover = document.getElementById('defaultPopover')!;
      const source = document.createElement('span');
      source.id = 'spanSource';
      document.body.append(source);
      popover.togglePopover({ source });
    });
    await expect.poll(log).toHaveLength(2);
    await page.evaluate(() => {
      const popover = document.getElementById('defaultPopover')!;
      popover.togglePopover({ source: document.getElementById('spanSource')! });
    });
    await expect
      .poll(log)
      .toEqual([
        'beforetoggle:open:spanSource',
        'toggle:open:spanSource',
        'beforetoggle:closed:null',
        'toggle:closed:null',
      ]);
  });

  test('a source inside a shadow root is retargeted to its host', async ({
    page,
  }) => {
    const log = await recordEvents(page, 'defaultPopover');
    await page.evaluate(() => {
      const host = document.createElement('div');
      host.id = 'sourceHost';
      document.body.append(host);
      const root = host.attachShadow({ mode: 'open' });
      const button = document.createElement('button');
      button.id = 'shadowButton';
      root.append(button);
      const popover = document.getElementById('defaultPopover')!;
      const inner: string[] = [];
      (window as unknown as { innerSource: string[] }).innerSource = inner;
      popover.addEventListener('beforetoggle', (event) => {
        // Unretargeted, the source is the button in the shadow root. The
        // listener on the popover, in the light DOM, must see the host.
        inner.push(
          String(
            (event as ToggleEvent & { source: Element | null }).source === host,
          ),
        );
      });
      popover.showPopover({ source: button });
    });
    await expect
      .poll(log)
      .toEqual(['beforetoggle:open:sourceHost', 'toggle:open:sourceHost']);
    expect(
      await page.evaluate(
        () => (window as unknown as { innerSource: string[] }).innerSource,
      ),
    ).toEqual(['true']);
  });

  test('light dismiss sets source to null', async ({ page }) => {
    const log = await recordEvents(page, 'defaultPopover');
    await page.click('button[popovertarget=defaultPopover]');
    await expect(page.locator('#defaultPopover')).toBeVisible();
    await expect.poll(log).toHaveLength(2);
    await page.mouse.click(5, 5);
    await expect(page.locator('#defaultPopover')).toBeHidden();
    await expect.poll(log).toHaveLength(4);
    expect((await log()).slice(2)).toEqual([
      'beforetoggle:closed:null',
      'toggle:closed:null',
    ]);
  });

  test('after dispatch, source is retargeted to the outermost host', async ({
    page,
  }) => {
    const result = await page.evaluate(() => {
      const outerHost = document.createElement('div');
      document.body.append(outerHost);
      const innerHost = document.createElement('div');
      outerHost.attachShadow({ mode: 'open' }).append(innerHost);
      const button = document.createElement('button');
      innerHost.attachShadow({ mode: 'closed' }).append(button);
      const popover = document.getElementById('defaultPopover')!;
      let held: (ToggleEvent & { source: Element | null }) | null = null;
      popover.addEventListener('beforetoggle', (event) => {
        held = event as ToggleEvent & { source: Element | null };
      });
      popover.showPopover({ source: button });
      return held!.source === outerHost;
    });
    expect(result).toBe(true);
  });

  test('new ToggleEvent() throws for a source that is not an element', async ({
    page,
  }) => {
    const errors = await page.evaluate(() =>
      [{}, document].map((source) => {
        try {
          new ToggleEvent('toggle', { source } as EventInit);
          return 'no error';
        } catch (error) {
          return (error as Error).name;
        }
      }),
    );
    expect(errors).toEqual(['TypeError', 'TypeError']);
  });

  test('new ToggleEvent() keeps source, and defaults it to null', async ({
    page,
  }) => {
    const result = await page.evaluate(() => {
      const source = document.createElement('button');
      const withSource = new ToggleEvent('toggle', {
        source,
      } as EventInit) as ToggleEvent & { source: Element | null };
      const withoutSource = new ToggleEvent('toggle') as ToggleEvent & {
        source: Element | null;
      };
      return [withSource.source === source, withoutSource.source];
    });
    expect(result).toEqual([true, null]);
  });
});
