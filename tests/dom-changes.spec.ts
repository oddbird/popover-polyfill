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
  const result = await page.evaluate(async () => {
    const p = window.mk('auto');
    await window.openAll(p);
    p.el.remove();
    const open = p.el.matches(':popover-open');
    await window.tick();
    return { open, log: p.log };
  });
  expect(result).toEqual({ open: false, log: [] });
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
  test(`removing a popover from inside ${mode === 'open' ? 'an' : 'a'} ${mode} shadow root hides it`, async ({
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

test('showing another popover from beforetoggle during an attribute change still hides the changed popover', async ({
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

test('attribute change from a listener during a show does not freeze', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const outer = window.mk('auto');
    const middle = window.mk('auto', outer.el);
    const inner = window.mk('auto', middle.el);
    await window.openAll(outer, middle);
    inner.el.addEventListener('beforetoggle', (event) => {
      if ((event as ToggleEvent).newState === 'open') {
        outer.el.setAttribute('popover', 'manual');
      }
    });
    inner.el.showPopover();
    await window.tick();
    return [outer, middle, inner].map((p) => p.el.matches(':popover-open'));
  });
  expect(result).toEqual([false, false, true]);
});

test('a show refused during its own hides does not freeze later shows', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const a = window.mk('auto');
    const x = window.mk('manual');
    const b = window.mk('auto');
    const c = window.mk('auto');
    await window.openAll(a, x);
    a.el.addEventListener('beforetoggle', (event) => {
      if ((event as ToggleEvent).newState === 'closed') {
        x.el.setAttribute('popover', 'auto');
      }
    });
    x.el.addEventListener('beforetoggle', (event) => {
      if ((event as ToggleEvent).newState === 'closed') {
        b.el.removeAttribute('popover');
      }
    });
    try {
      b.el.showPopover();
    } catch {
      // Native throws InvalidStateError here.
    }
    const bOpen = b.el.matches(':popover-open');
    b.el.setAttribute('popover', 'auto');
    c.el.showPopover();
    await window.tick();
    return { bOpen, c: c.el.matches(':popover-open') };
  });
  expect(result).toEqual({ bOpen: false, c: true });
});

test('a popover that cannot be hidden does not freeze the next show', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const dialog = document.createElement('dialog');
    dialog.popover = 'auto';
    document.body.append(dialog);
    const b = window.mk('auto');
    dialog.showPopover();
    dialog.setAttribute('open', '');
    b.el.showPopover();
    await window.tick();
    return {
      dialog: dialog.matches(':popover-open'),
      b: b.el.matches(':popover-open'),
    };
  });
  expect(result).toEqual({ dialog: false, b: true });
});

for (const target of ['template', 'document'] as const) {
  test(`popover moved into ${target === 'template' ? 'a template' : 'another document'} closes without events`, async ({
    page,
  }) => {
    const result = await page.evaluate(async (target) => {
      const a = window.mk('auto');
      const b = window.mk('auto');
      await window.openAll(a);
      const destination =
        target === 'template'
          ? document.createElement('template').content
          : document.implementation.createHTMLDocument('other').body;
      destination.append(a.el);
      b.el.showPopover();
      await window.tick();
      return {
        a: a.el.matches(':popover-open'),
        b: b.el.matches(':popover-open'),
        aLog: a.log,
      };
    }, target);
    expect(result).toEqual({ a: false, b: true, aLog: [] });
  });
}

test('changing auto to manual and back in one task hides it', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const a = window.mk('auto');
    await window.openAll(a);
    a.el.setAttribute('popover', 'manual');
    a.el.setAttribute('popover', 'auto');
    await window.tick();
    return { open: a.el.matches(':popover-open'), log: a.log };
  });
  expect(result).toEqual({ open: false, log: ['bt:closed', 't:closed'] });
});

test('the popover property setter hides at once', async ({ page }) => {
  const log = await page.evaluate(async () => {
    const a = window.mk('auto');
    await window.openAll(a);
    a.el.popover = 'manual';
    return [...a.log];
  });
  expect(log).toEqual(['bt:closed']);
});

test('togglePopover and hidePopover see a removal in the same task', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const a = window.mk('auto');
    const b = window.mk('manual');
    await window.openAll(a, b);
    a.el.remove();
    document.body.append(a.el);
    const toggled = a.el.togglePopover();
    b.el.remove();
    document.body.append(b.el);
    b.el.hidePopover();
    await window.tick();
    return { toggled, bLog: b.log };
  });
  expect(result).toEqual({ toggled: true, bLog: [] });
});

test('a dropped popover resets its invoker', async ({ page }) => {
  const result = await page.evaluate(async () => {
    if (/native code/.test(HTMLElement.prototype.showPopover.toString())) {
      return 'native';
    }
    const dialog = document.createElement('dialog');
    dialog.popover = 'auto';
    const button = document.createElement('button');
    button.popoverTargetElement = dialog;
    document.body.append(button, dialog);
    button.click();
    const opened = button.getAttribute('aria-expanded');
    dialog.setAttribute('open', '');
    window.mk('auto').el.showPopover();
    return [opened, button.getAttribute('aria-expanded')];
  });
  // Native popover does not set `aria-expanded` as an attribute.
  test.skip(result === 'native', 'polyfill only');
  expect(result).toEqual(['true', 'false']);
});

test('an invoker set by element reference works after its popover is re-added', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const p = window.mk('auto');
    const button = document.createElement('button');
    button.popoverTargetElement = p.el;
    document.body.append(button);
    button.click();
    await window.tick();
    p.el.remove();
    await window.tick();
    document.body.append(p.el);
    button.click();
    await window.tick();
    return {
      linked: button.popoverTargetElement === p.el,
      open: p.el.matches(':popover-open'),
    };
  });
  expect(result).toEqual({ linked: true, open: true });
});

test('a popover removed in another popover’s beforetoggle listener closes without events', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const a1 = window.mk('auto');
    const a2 = window.mk('auto', a1.el);
    const b = window.mk('auto', a1.el);
    await window.openAll(a1, a2);
    b.el.addEventListener('beforetoggle', (event) => {
      if ((event as ToggleEvent).newState === 'open') a2.el.remove();
    });
    b.el.showPopover();
    await window.tick();
    return {
      open: [a1, a2, b].map((p) => p.el.matches(':popover-open')),
      a2Log: a2.log,
    };
  });
  expect(result).toEqual({ open: [true, false, true], a2Log: [] });
});

test('a nested popover that cannot be hidden does not freeze a sibling show', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const a = window.mk('auto');
    const dialog = document.createElement('dialog');
    dialog.popover = 'auto';
    a.el.append(dialog);
    const b = window.mk('auto', a.el);
    await window.openAll(a);
    dialog.showPopover();
    dialog.setAttribute('open', '');
    b.el.showPopover();
    await window.tick();
    return [a.el, dialog, b.el].map((el) => el.matches(':popover-open'));
  });
  expect(result).toEqual([true, false, true]);
});

test('a hint popover that cannot be hidden does not freeze an auto show', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const dialog = document.createElement('dialog');
    dialog.popover = 'hint';
    document.body.append(dialog);
    const b = window.mk('auto');
    dialog.showPopover();
    dialog.setAttribute('open', '');
    b.el.showPopover();
    await window.tick();
    return [dialog, b.el].map((el) => el.matches(':popover-open'));
  });
  expect(result).toEqual([false, true]);
});

test('popover moved into another document closes the stack above it', async ({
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
    document.implementation.createHTMLDocument('other').body.append(a.el);
    await window.tick();
    return b.el.matches(':popover-open');
  });
  expect(result).toBe(false);
});

test('removed dialog popover with the open attribute closes', async ({
  page,
}) => {
  const open = await page.evaluate(async () => {
    const dialog = document.createElement('dialog');
    dialog.popover = 'auto';
    document.body.append(dialog);
    dialog.showPopover();
    dialog.setAttribute('open', '');
    dialog.remove();
    await window.tick();
    return dialog.matches(':popover-open');
  });
  expect(open).toBe(false);
});

for (const opened of [false, true]) {
  test(`popover ${opened ? 'moved open into' : 'inside'} a same-origin iframe can be shown`, async ({
    page,
  }) => {
    const result = await page.evaluate(async (opened) => {
      const iframe = document.createElement('iframe');
      document.body.append(iframe);
      const p = window.mk('auto');
      if (opened) await window.openAll(p);
      iframe.contentDocument!.body.append(p.el);
      await window.tick();
      // Firefox gives a moved element the iframe's prototypes, which the
      // polyfill does not patch (see the README caveats). Call this window's
      // methods directly, so the test reaches the polyfill in every browser.
      const sameRealm =
        Object.getPrototypeOf(p.el) === HTMLDivElement.prototype;
      const matches = (el: Element) =>
        Element.prototype.matches.call(el, ':popover-open');
      const openBefore = matches(p.el);
      HTMLElement.prototype.showPopover.call(p.el);
      await window.tick();
      return { sameRealm, openBefore, open: matches(p.el), log: p.log };
    }, opened);
    // Reaching this line shows that the page did not freeze.
    test.skip(!result.sameRealm, 'the element uses the iframe prototypes');
    // A moved open popover closes without events, then it opens again.
    expect(result).toEqual({
      sameRealm: true,
      openBefore: false,
      open: true,
      log: ['bt:open', 't:open'],
    });
  });
}

test('popover moved into an iframe in its own beforetoggle listener does not open', async ({
  page,
}) => {
  const open = await page.evaluate(async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const p = window.mk('auto');
    p.el.addEventListener('beforetoggle', (event) => {
      if ((event as ToggleEvent).newState === 'open') {
        iframe.contentDocument!.body.append(p.el);
      }
    });
    try {
      p.el.showPopover();
    } catch {
      // Native throws InvalidStateError here.
    }
    await window.tick();
    return Element.prototype.matches.call(p.el, ':popover-open');
  });
  expect(open).toBe(false);
});

test('a hint popover changed to manual hides with events', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const h = window.mk('hint');
    await window.openAll(h);
    h.el.setAttribute('popover', 'manual');
    await window.tick();
    return { open: h.el.matches(':popover-open'), log: h.log };
  });
  expect(result).toEqual({ open: false, log: ['bt:closed', 't:closed'] });
});

test('selector queries see a removal in the same task', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const p = window.mk('auto');
    p.el.id = 'removed';
    await window.openAll(p);
    p.el.remove();
    document.body.append(p.el);
    return [
      p.el.closest(':popover-open') === null,
      document.querySelector('#removed:popover-open') === null,
      document.querySelectorAll(':popover-open').length,
    ];
  });
  expect(result).toEqual([true, true, 0]);
});
