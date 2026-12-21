import { expect, test } from '@playwright/test';

// Each test builds its own popovers with `window.mk`, which logs
// `bt:<newState>` for `beforetoggle` and `t:<newState>` for `toggle`.
// Tests wait for the open `toggle`, then clear the log before they change
// anything: native popover merges a pending `toggle` event, the polyfill
// does not.
interface Logged {
  el: HTMLElement;
  log: string[];
}

declare global {
  interface Window {
    mk(type: string | null, parent?: Node): Logged;
    tick(): Promise<void>;
    openAll(...items: Logged[]): Promise<void>;
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    window.mk = (type, parent = document.body) => {
      const el = document.createElement('div');
      if (type !== null) el.setAttribute('popover', type);
      el.textContent = 'popover';
      const log: string[] = [];
      const record = (prefix: string) => (event: Event) =>
        log.push(`${prefix}:${(event as ToggleEvent).newState}`);
      el.addEventListener('beforetoggle', record('bt'));
      el.addEventListener('toggle', record('t'));
      parent.appendChild(el);
      return { el, log };
    };
    window.tick = () => new Promise((resolve) => setTimeout(resolve, 30));
    window.openAll = async (...items) => {
      for (const item of items) item.el.showPopover();
      await window.tick();
      for (const item of items) item.log.length = 0;
    };
  });
});

test('removing the popover attribute does not freeze the next auto popover', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const a = window.mk('auto');
    const b = window.mk('auto');
    await window.openAll(a);
    a.el.removeAttribute('popover');
    b.el.showPopover();
    await window.tick();
    return {
      a: a.el.matches(':popover-open'),
      b: b.el.matches(':popover-open'),
      aLog: a.log,
    };
  });
  expect(result).toEqual({
    a: false,
    b: true,
    aLog: ['bt:closed', 't:closed'],
  });
});

test('removed open popover is closed at once', async ({ page }) => {
  const open = await page.evaluate(async () => {
    const p = window.mk('auto');
    await window.openAll(p);
    p.el.remove();
    return p.el.matches(':popover-open');
  });
  expect(open).toBe(false);
});

test('removed and re-added popover can be shown again', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const p = window.mk('auto');
    await window.openAll(p);
    p.el.remove();
    document.body.append(p.el);
    p.el.showPopover();
    await window.tick();
    return { open: p.el.matches(':popover-open'), log: p.log };
  });
  expect(result).toEqual({ open: true, log: ['bt:open', 't:open'] });
});

test('auto changed to manual is not light dismissed', async ({ page }) => {
  await page.evaluate(async () => {
    const b = window.mk('auto');
    b.el.id = 'b';
    await window.openAll(b);
    b.el.popover = 'manual';
    b.el.showPopover();
  });
  await expect(page.locator('#b')).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(page.locator('#b')).toBeVisible();
});

test('changing auto to manual hides with events', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const a = window.mk('auto');
    await window.openAll(a);
    a.el.setAttribute('popover', 'manual');
    await window.tick();
    return { open: a.el.matches(':popover-open'), log: a.log };
  });
  expect(result).toEqual({ open: false, log: ['bt:closed', 't:closed'] });
});

test('changing between equal states keeps it open', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const a = window.mk('auto');
    const m = window.mk('manual');
    await window.openAll(a, m);
    a.el.setAttribute('popover', '');
    a.el.setAttribute('popover', 'AUTO');
    m.el.setAttribute('popover', 'bogus');
    await window.tick();
    return [
      a.el.matches(':popover-open'),
      a.log,
      m.el.matches(':popover-open'),
      m.log,
    ];
  });
  expect(result).toEqual([true, [], true, []]);
});

test('removing an ancestor hides the popover without events', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const wrap = document.createElement('section');
    document.body.append(wrap);
    const p = window.mk('auto', wrap);
    await window.openAll(p);
    wrap.remove();
    await window.tick();
    return { open: p.el.matches(':popover-open'), log: p.log };
  });
  expect(result).toEqual({ open: false, log: [] });
});

test('removing a shadow host hides the popover inside', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const p = window.mk('auto', host.attachShadow({ mode: 'open' }));
    await window.openAll(p);
    host.remove();
    await window.tick();
    return { open: p.el.matches(':popover-open'), log: p.log };
  });
  expect(result).toEqual({ open: false, log: [] });
});

for (const mode of ['open', 'closed'] as const) {
  test(`removing a popover from inside a ${mode} shadow root hides it`, async ({
    page,
  }) => {
    const result = await page.evaluate(async (mode) => {
      const host = document.createElement('div');
      document.body.append(host);
      const p = window.mk('auto', host.attachShadow({ mode }));
      await window.openAll(p);
      p.el.remove();
      await window.tick();
      return { open: p.el.matches(':popover-open'), log: p.log };
    }, mode);
    expect(result).toEqual({ open: false, log: [] });
  });
}

test('removing a lower popover closes the stack above without events', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const a = window.mk('auto');
    const b = window.mk('auto');
    const button = document.createElement('button');
    button.popoverTargetElement = b.el;
    a.el.append(button);
    await window.openAll(a);
    button.click();
    await window.tick();
    const bothOpen =
      a.el.matches(':popover-open') && b.el.matches(':popover-open');
    a.log.length = 0;
    b.log.length = 0;
    a.el.remove();
    await window.tick();
    return [
      bothOpen,
      a.el.matches(':popover-open'),
      b.el.matches(':popover-open'),
      a.log,
      b.log,
    ];
  });
  expect(result).toEqual([true, false, false, [], []]);
});

test('changing a lower popover closes the stack above with events', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const a = window.mk('auto');
    const b = window.mk('auto');
    const button = document.createElement('button');
    button.popoverTargetElement = b.el;
    a.el.append(button);
    await window.openAll(a);
    button.click();
    await window.tick();
    const bothOpen =
      a.el.matches(':popover-open') && b.el.matches(':popover-open');
    a.log.length = 0;
    b.log.length = 0;
    a.el.setAttribute('popover', 'manual');
    await window.tick();
    return [
      bothOpen,
      a.el.matches(':popover-open'),
      b.el.matches(':popover-open'),
      a.log,
      b.log,
    ];
  });
  expect(result).toEqual([
    true,
    false,
    false,
    ['bt:closed', 't:closed'],
    ['bt:closed', 't:closed'],
  ]);
});

test('attribute change restores focus', async ({ page }) => {
  const active = await page.evaluate(async () => {
    const opener = document.createElement('button');
    opener.id = 'opener';
    document.body.append(opener);
    opener.focus();
    const a = window.mk('auto');
    const inner = document.createElement('button');
    a.el.append(inner);
    await window.openAll(a);
    inner.focus();
    a.el.popover = 'manual';
    await window.tick();
    return document.activeElement?.id;
  });
  expect(active).toBe('opener');
});

test('showing another popover from beforetoggle during an attribute change does not freeze', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const a = window.mk('auto');
    const b = window.mk('auto');
    await window.openAll(a);
    a.el.addEventListener('beforetoggle', (event) => {
      if ((event as ToggleEvent).newState === 'closed') b.el.showPopover();
    });
    a.el.removeAttribute('popover');
    await window.tick();
    return {
      a: a.el.matches(':popover-open'),
      b: b.el.matches(':popover-open'),
    };
  });
  expect(result.a).toBe(false);
  // Native leaves `b` closed, because it refuses a show during a hide. The
  // polyfill opens `b`. See https://github.com/oddbird/popover-polyfill/issues/337
});

test('popover moved in its own beforetoggle listener stays open', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const wrap = document.createElement('section');
    document.body.append(wrap);
    const p = window.mk('auto', wrap);
    p.el.addEventListener('beforetoggle', (event) => {
      if ((event as ToggleEvent).newState === 'open')
        document.body.append(p.el);
    });
    p.el.showPopover();
    const sync = p.el.matches(':popover-open');
    await window.tick();
    return { sync, open: p.el.matches(':popover-open') };
  });
  expect(result).toEqual({ sync: true, open: true });
});

test('invoker opens a popover that was removed and re-added in the same task', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const p = window.mk('auto');
    const button = document.createElement('button');
    button.popoverTargetElement = p.el;
    document.body.append(button);
    await window.openAll(p);
    p.el.remove();
    document.body.append(p.el);
    button.click();
    await window.tick();
    return { open: p.el.matches(':popover-open'), log: p.log };
  });
  expect(result).toEqual({ open: true, log: ['bt:open', 't:open'] });
});
