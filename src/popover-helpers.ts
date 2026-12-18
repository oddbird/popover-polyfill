import { queuePopoverToggleEventTask, ToggleEvent } from './events.js';

// eslint-disable-next-line @typescript-eslint/no-empty-function
const ShadowRoot = globalThis.ShadowRoot || function () {};

// eslint-disable-next-line @typescript-eslint/no-empty-function
const HTMLDialogElement = globalThis.HTMLDialogElement || function () {};

const topLayerElements = new WeakMap<Document, Set<HTMLElement>>();
const autoPopoverList = new WeakMap<Document, Set<HTMLElement>>();
const hintPopoverList = new WeakMap<Document, Set<HTMLElement>>();
export const visibilityState = new WeakMap<HTMLElement, 'hidden' | 'showing'>();

function getPopoverVisibilityState(popover: HTMLElement): 'hidden' | 'showing' {
  return visibilityState.get(popover) || 'hidden';
}

const popoverInvoker = new WeakMap<
  HTMLElement,
  HTMLButtonElement | HTMLInputElement
>();

function lastSetElement(set: Set<HTMLElement>) {
  return [...set].pop() as HTMLElement;
}

// https://html.spec.whatwg.org/#popover-target-attribute-activation-behavior
export function popoverTargetAttributeActivationBehavior(
  element: HTMLButtonElement | HTMLInputElement,
) {
  const popover = element.popoverTargetElement;
  if (!(popover instanceof HTMLElement)) {
    return;
  }
  const visibility = getPopoverVisibilityState(popover);
  if (element.popoverTargetAction === 'show' && visibility === 'showing') {
    return;
  }
  if (element.popoverTargetAction === 'hide' && visibility === 'hidden') return;
  if (visibility === 'showing') {
    hidePopover(popover, true, true);
  } else if (checkPopoverValidity(popover, false)) {
    popoverInvoker.set(popover, element);
    showPopover(popover);
  }
}

// https://html.spec.whatwg.org/#check-popover-validity
function checkPopoverValidity(
  element: HTMLElement,
  expectedToBeShowing: boolean,
) {
  if (
    element.popover !== 'auto' &&
    element.popover !== 'manual' &&
    element.popover !== 'hint'
  ) {
    return false;
  }
  if (!element.isConnected) return false;
  if (expectedToBeShowing && getPopoverVisibilityState(element) !== 'showing') {
    return false;
  }
  if (!expectedToBeShowing && getPopoverVisibilityState(element) !== 'hidden') {
    return false;
  }
  if (element instanceof HTMLDialogElement && element.hasAttribute('open')) {
    return false;
  }
  if (document.fullscreenElement === element) return false;
  return true;
}

// https://html.spec.whatwg.org/#get-the-popover-stack-position
function getStackPosition(popover?: HTMLElement) {
  if (!popover) return 0;
  const autoPopovers = autoPopoverList.get(document) || new Set();
  const hintPopovers = hintPopoverList.get(document) || new Set();
  if (hintPopovers.has(popover)) {
    return [...hintPopovers].indexOf(popover) + autoPopovers.size + 1;
  }
  if (autoPopovers.has(popover)) {
    return [...autoPopovers].indexOf(popover) + 1;
  }
  return 0;
}

// https://html.spec.whatwg.org/#topmost-clicked-popover
function topMostClickedPopover(target: HTMLElement) {
  const clickedPopover = nearestInclusiveOpenPopover(target);
  const invokerPopover = nearestInclusiveTargetPopoverForInvoker(target);
  if (getStackPosition(clickedPopover) > getStackPosition(invokerPopover)) {
    return clickedPopover;
  }
  return invokerPopover;
}

// https://html.spec.whatwg.org/#topmost-auto-popover
function topmostAutoOrHintPopover(document: Document): HTMLElement | null {
  let topmostPopover: HTMLElement;
  const hintPopovers = hintPopoverList.get(document) || new Set();
  const autoPopovers = autoPopoverList.get(document) || new Set();
  const usedStack =
    hintPopovers.size > 0
      ? hintPopovers
      : autoPopovers.size > 0
        ? autoPopovers
        : null;

  if (usedStack) {
    topmostPopover = lastSetElement(usedStack);
    // This deviates from the spec to verify that the popover is still connected
    if (!topmostPopover.isConnected) {
      usedStack.delete(topmostPopover);
      return topmostAutoOrHintPopover(document);
    }
    return topmostPopover;
  }
  return null;
}

function topMostPopoverInList(list: Set<HTMLElement>): HTMLElement | null {
  for (const popover of list || []) {
    if (!popover.isConnected) {
      list!.delete(popover);
    } else {
      return popover;
    }
  }
  return null;
}

export function getRootNode(node: Node): Node {
  if (typeof node.getRootNode === 'function') {
    return node.getRootNode();
  }
  if (node.parentNode) return getRootNode(node.parentNode);
  return node;
}

// https://html.spec.whatwg.org/#nearest-inclusive-open-popover
function nearestInclusiveOpenPopover(
  node: Node | null,
): HTMLElement | undefined {
  while (node) {
    if (
      node instanceof HTMLElement &&
      node.popover === 'auto' &&
      visibilityState.get(node) === 'showing'
    ) {
      return node;
    }
    node =
      (node instanceof Element && node.assignedSlot) ||
      node.parentElement ||
      getRootNode(node);
    if (node instanceof ShadowRoot) node = node.host;
    if (node instanceof Document) return;
  }
}

// https://html.spec.whatwg.org/#popover-light-dismiss:nearest-inclusive-target-popover-for-invoker
function nearestInclusiveTargetPopoverForInvoker(
  node: Node | null,
): HTMLElement | undefined {
  while (node) {
    const nodePopover = (node as HTMLButtonElement).popoverTargetElement;
    if (nodePopover instanceof HTMLElement) return nodePopover;
    node = node.parentElement || getRootNode(node);
    if (node instanceof ShadowRoot) node = node.host;
    if (node instanceof Document) return;
  }
}

// https://html.spec.whatwg.org/#topmost-popover-ancestor
function topMostPopoverAncestor(
  newPopover: HTMLElement,
  list: Set<HTMLElement>,
  invoker: HTMLElement | null,
): HTMLElement | null {
  const popoverPositions = new Map();
  let i = 0;
  for (const popover of list || []) {
    popoverPositions.set(popover, i);
    i += 1;
  }
  popoverPositions.set(newPopover, i);
  // eslint-disable-next-line no-useless-assignment
  i += 1;
  let topMostPopoverAncestor: HTMLElement | null = null;
  function checkAncestor(candidate: Node | null) {
    if (!candidate) return;
    let okNesting = false;
    let candidateAncestor: HTMLElement | null = null;
    while (!okNesting) {
      candidateAncestor = nearestInclusiveOpenPopover(candidate) || null;
      if (candidateAncestor === null) return;
      if (!popoverPositions.has(candidateAncestor)) return;
      if (
        newPopover.popover === 'hint' ||
        candidateAncestor.popover === 'auto'
      ) {
        okNesting = true;
      }
      if (!okNesting) {
        candidate = candidateAncestor.parentElement;
      }
    }
    const candidatePosition = popoverPositions.get(candidateAncestor) ?? null;
    if (
      topMostPopoverAncestor === null ||
      popoverPositions.get(topMostPopoverAncestor) < candidatePosition
    ) {
      topMostPopoverAncestor = candidateAncestor!;
    }
  }
  checkAncestor(newPopover.parentElement || getRootNode(newPopover));
  checkAncestor(invoker);
  return topMostPopoverAncestor;
}

function hasValidTabIndexAttribute(element: HTMLElement): boolean {
  const value = element.getAttribute('tabindex');
  return value !== null && !Number.isNaN(parseInt(value, 10));
}

// An approximation of whether `element` is a focusable area, including
// elements that can only be focused by script or click (e.g. tabindex="-1").
// This is not spec compliant: it does not check rendering (display: none,
// visibility, inert, etc.).
// Spec: https://html.spec.whatwg.org/#focusable-area
function isFocusableArea(element: HTMLElement): boolean {
  if (element.hidden) return false;
  // `:disabled` also matches controls disabled by an ancestor
  // `<fieldset disabled>`, which the `disabled` property does not reflect.
  if (element.matches(':disabled')) return false;
  if (element instanceof HTMLInputElement && element.type === 'hidden') {
    return false;
  }
  if (
    element instanceof HTMLAnchorElement &&
    !element.hasAttribute('href') &&
    !hasValidTabIndexAttribute(element)
  ) {
    return false;
  }
  return element.tabIndex >= 0 || hasValidTabIndexAttribute(element);
}

// Spec: https://html.spec.whatwg.org/#sequentially-focusable
function isSequentiallyFocusable(element: HTMLElement): boolean {
  return isFocusableArea(element) && element.tabIndex >= 0;
}

// Spec:  https://html.spec.whatwg.org/#focus-delegate
//
// This method does not fully match the spec. The focusDelegate spec accounts
// for the focusTarget having a shadow root. Since this is only called on dialog
// elements, and dialog elements can not be shadow hosts, that code is excluded.
function focusDelegate(focusTarget: HTMLElement): HTMLElement | null {
  const autofocusDelegateRes = autofocusDelegate(focusTarget);
  if (autofocusDelegateRes) {
    return autofocusDelegateRes;
  }

  // Check descendants for focusable elements
  const walker = focusTarget.ownerDocument.createTreeWalker(
    focusTarget,
    NodeFilter.SHOW_ELEMENT,
  );
  let descendant: Node | null = walker.nextNode();
  while (descendant) {
    // this is not spec compliant
    if (isSequentiallyFocusable(descendant as HTMLElement)) {
      return descendant as HTMLElement;
    }
    descendant = walker.nextNode();
  }
  return null;
}

// https://html.spec.whatwg.org/multipage/interaction.html#autofocus-delegate
function autofocusDelegate(subject: ParentNode): HTMLElement | null {
  const autofocusElements =
    subject.querySelectorAll<HTMLElement>('[autofocus]');
  return (
    Array.from(autofocusElements).find((el) => isFocusableArea(el)) || null
  );
}

function dialogFocusingSteps(dialog: HTMLDialogElement): void {
  const control = dialog.hasAttribute('autofocus')
    ? dialog
    : (focusDelegate(dialog) ?? dialog);
  control.focus();
}

// https://html.spec.whatwg.org/#popover-focusing-steps
function popoverFocusingSteps(subject: HTMLElement): void {
  // 1. Check allow focus (skipped)
  // 2. If subject is a dialog element, then run dialog focusing steps and return
  if (subject instanceof HTMLDialogElement) {
    dialogFocusingSteps(subject);
    return;
  }
  // 3. If subject has the autofocus attribute, focus it.
  if (subject.hasAttribute('autofocus')) {
    subject.focus();
    return;
  }
  // 4. Otherwise, let control be the autofocus delegate for subject
  autofocusDelegate(subject)?.focus();
}

// Skips elements the browser skips when tabbing, such as those inside a closed
// popover.
// Also skips `visibility: hidden` elements, which can't be focused.
function isRendered(element: HTMLElement): boolean {
  if ('checkVisibility' in HTMLElement.prototype) {
    return element.checkVisibility({
      visibilityProperty: true,
      // Older browsers support only the `checkVisibilityCSS` name.
      checkVisibilityCSS: true,
    });
  }
  // checkVisibility() is missing in some browsers that need the polyfill
  // (e.g. Safari before 17.4).
  return (
    element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility === 'visible'
  );
}

// Inert elements can't be focused. Where `inert` isn't supported, the
// attribute does nothing, so it's ignored.
function isInert(element: HTMLElement): boolean {
  return 'inert' in element && element.closest('[inert]') !== null;
}

function isTabbable(element: Node): element is HTMLElement {
  return (
    element instanceof HTMLElement &&
    isSequentiallyFocusable(element) &&
    isRendered(element) &&
    !isInert(element)
  );
}

function hasSequentiallyFocusableContent(popover: HTMLElement): boolean {
  const walker = popover.ownerDocument.createTreeWalker(
    popover,
    NodeFilter.SHOW_ELEMENT,
  );
  // The walker starts on the popover itself, which may be focusable.
  do {
    if (isTabbable(walker.currentNode)) return true;
  } while (walker.nextNode());
  return false;
}

// Orders popovers so each comes after any popover that contains it or its
// invoker. Moving the outer popover's contents then carries the inner
// popover's contents along, and moving the inner popover afterwards puts them
// after its own invoker. Neither DOM order nor the order the popovers opened
// is enough on its own: an inner popover can be outside the outer one in the
// DOM, and a manual outer popover can be reopened after the inner one.
function orderPopoversForTabbing(popovers: HTMLElement[]): HTMLElement[] {
  const ordered = new Set<HTMLElement>();
  const visiting = new Set<HTMLElement>();
  const visit = (popover: HTMLElement) => {
    // `visiting` guards against cycles, e.g. two popovers that each contain
    // the other's invoker.
    if (ordered.has(popover) || visiting.has(popover)) return;
    visiting.add(popover);
    const invoker = popoverInvoker.get(popover)!;
    for (const other of popovers) {
      if (
        other !== popover &&
        (other.contains(popover) || other.contains(invoker))
      ) {
        visit(other);
      }
    }
    visiting.delete(popover);
    ordered.add(popover);
  };
  popovers.forEach(visit);
  return [...ordered];
}

// In the spec, a showing popover's contents follow its invoker in the
// sequential focus navigation order, wherever the popover is in the DOM. The
// polyfill can't change the browser's order, so this compares the order the
// browser will use (DOM order) with the order the spec describes, and moves
// focus only when they disagree.
//
// This is an approximation: it ignores positive tabindex values, radio groups
// and elements inside other shadow roots.
// Spec: https://html.spec.whatwg.org/#flattened-tabindex-ordered-focus-navigation-scope
export function handleTabNavigation(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.isComposing
  ) {
    return;
  }
  const focused = event.composedPath()[0];
  if (!(focused instanceof HTMLElement)) return;
  const document = focused.ownerDocument;
  // A popover with nothing focusable inside doesn't change the order.
  const invokedPopovers = [...(topLayerElements.get(document) || [])].filter(
    (popover) =>
      popoverInvoker.has(popover) && hasSequentiallyFocusableContent(popover),
  );
  if (!invokedPopovers.length) return;
  const root = getRootNode(focused);
  if (!(root instanceof Document || root instanceof ShadowRoot)) return;

  const domOrder: HTMLElement[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  while (walker.nextNode()) {
    const element = walker.currentNode;
    if (!isTabbable(element)) continue;
    // If an element has a positive tabindex, use the browser's default.
    if (element.tabIndex > 0) return;
    domOrder.push(element);
  }
  if (!domOrder.includes(focused)) return;

  let popoverOrder = [...domOrder];
  for (const popover of orderPopoversForTabbing(invokedPopovers)) {
    const invoker = popoverInvoker.get(popover)!;
    // If the invoker isn't in the tab order (e.g. tabindex="-1"), leave the
    // popover's contents in DOM order. The spec removes them from the tab
    // order instead.
    if (popover.contains(invoker) || !popoverOrder.includes(invoker)) {
      continue;
    }
    const contents = popoverOrder.filter((el) => popover.contains(el));
    popoverOrder = popoverOrder.filter((el) => !popover.contains(el));
    popoverOrder.splice(popoverOrder.indexOf(invoker) + 1, 0, ...contents);
  }

  const step = event.shiftKey ? -1 : 1;
  const expected = popoverOrder[popoverOrder.indexOf(focused) + step];
  const browserDefault = domOrder[domOrder.indexOf(focused) + step];
  // When `expected` is undefined, focus should leave the page, which script
  // can't do, so the browser's default is used.
  if (!expected || expected === browserDefault) return;
  expected.focus();
  // If `expected` can't take focus after all, the browser's default is used,
  // rather than leaving focus where it is.
  if (root.activeElement === expected) event.preventDefault();
}

const previouslyFocusedElements = new WeakMap<HTMLElement, HTMLElement>();

// https://html.spec.whatwg.org/#show-popover
export function showPopover(element: HTMLElement) {
  if (!checkPopoverValidity(element, false)) {
    return;
  }
  const document = element.ownerDocument;
  if (
    !element.dispatchEvent(
      new ToggleEvent('beforetoggle', {
        cancelable: true,
        oldState: 'closed',
        newState: 'open',
      }),
    )
  ) {
    return;
  }
  if (!checkPopoverValidity(element, false)) {
    return;
  }
  let shouldRestoreFocus = false;
  const originalType = element.popover;
  let stackToAppendTo = null;
  const invoker = popoverInvoker.get(element) || null;
  const autoAncestor = topMostPopoverAncestor(
    element,
    autoPopoverList.get(document) || new Set(),
    invoker,
  );
  const hintAncestor = topMostPopoverAncestor(
    element,
    hintPopoverList.get(document) || new Set(),
    invoker,
  );
  if (originalType === 'auto') {
    // Close all hint popovers
    closeAllOpenPopoversInList(
      hintPopoverList.get(document) || new Set(),
      shouldRestoreFocus,
      true,
    );
    const ancestor = autoAncestor || document;
    hideAllPopoversUntil(ancestor, shouldRestoreFocus, true);
    stackToAppendTo = 'auto';
  }
  if (originalType === 'hint') {
    if (hintAncestor) {
      hideAllPopoversUntil(hintAncestor, shouldRestoreFocus, true);
      stackToAppendTo = 'hint';
    } else {
      // Close all hint popovers
      closeAllOpenPopoversInList(
        hintPopoverList.get(document) || new Set(),
        shouldRestoreFocus,
        true,
      );
      if (autoAncestor) {
        hideAllPopoversUntil(autoAncestor, shouldRestoreFocus, true);
        stackToAppendTo = 'auto';
      } else {
        stackToAppendTo = 'hint';
      }
    }
  }

  if (originalType === 'auto' || originalType === 'hint') {
    if (
      originalType !== element.popover ||
      !checkPopoverValidity(element, false)
    ) {
      return;
    }

    if (!topmostAutoOrHintPopover(document)) {
      shouldRestoreFocus = true;
    }

    if (stackToAppendTo === 'auto') {
      if (!autoPopoverList.has(document)) {
        autoPopoverList.set(document, new Set());
      }
      autoPopoverList.get(document)!.add(element);
    } else if (stackToAppendTo === 'hint') {
      if (!hintPopoverList.has(document)) {
        hintPopoverList.set(document, new Set());
      }
      hintPopoverList.get(document)!.add(element);
    }
  }

  previouslyFocusedElements.delete(element);
  const originallyFocusedElement = document.activeElement as HTMLElement;
  element.classList.add(':popover-open');
  visibilityState.set(element, 'showing');
  if (!topLayerElements.has(document)) {
    topLayerElements.set(document, new Set());
  }
  topLayerElements.get(document)!.add(element);
  setInvokerAriaExpanded(popoverInvoker.get(element), true);
  popoverFocusingSteps(element);
  if (
    shouldRestoreFocus &&
    originallyFocusedElement &&
    element.popover === 'auto'
  ) {
    previouslyFocusedElements.set(element, originallyFocusedElement);
  }
  queuePopoverToggleEventTask(element, 'closed', 'open');
}

// https://html.spec.whatwg.org/#hide-popover-algorithm
export function hidePopover(
  element: HTMLElement,
  focusPreviousElement = false,
  fireEvents = false,
) {
  if (!checkPopoverValidity(element, true)) {
    return;
  }
  const document = element.ownerDocument;
  if (['auto', 'hint'].includes(element.popover as string)) {
    hideAllPopoversUntil(element, focusPreviousElement, fireEvents);
    if (!checkPopoverValidity(element, true)) {
      return;
    }
  }
  const autoList = autoPopoverList.get(document) || new Set();
  const autoPopoverListContainsElement =
    autoList.has(element) && lastSetElement(autoList) === element;
  setInvokerAriaExpanded(popoverInvoker.get(element), false);
  popoverInvoker.delete(element);
  if (fireEvents) {
    element.dispatchEvent(
      new ToggleEvent('beforetoggle', {
        oldState: 'open',
        newState: 'closed',
      }),
    );
    if (
      autoPopoverListContainsElement &&
      lastSetElement(autoList) !== element
    ) {
      hideAllPopoversUntil(element, focusPreviousElement, fireEvents);
    }
    if (!checkPopoverValidity(element, true)) {
      return;
    }
  }
  topLayerElements.get(document)?.delete(element);
  autoList.delete(element);
  hintPopoverList.get(document)?.delete(element);
  element.classList.remove(':popover-open');
  visibilityState.set(element, 'hidden');
  if (fireEvents) {
    queuePopoverToggleEventTask(element, 'open', 'closed');
  }
  const previouslyFocusedElement = previouslyFocusedElements.get(element);
  if (previouslyFocusedElement) {
    previouslyFocusedElements.delete(element);
    // Only move focus back if focus is inside the popover. Asking the
    // popover's own root keeps this working inside (closed) shadow roots.
    const root = getRootNode(element) as Document | ShadowRoot;
    if (focusPreviousElement && element.contains(root.activeElement)) {
      previouslyFocusedElement.focus();
    }
  }
}

function closeAllOpenPopovers(
  document: Document,
  focusPreviousElement = false,
  fireEvents = false,
) {
  let popover = topmostAutoOrHintPopover(document);
  while (popover) {
    hidePopover(popover, focusPreviousElement, fireEvents);
    popover = topmostAutoOrHintPopover(document);
  }
}

function closeAllOpenPopoversInList(
  list: Set<HTMLElement>,
  focusPreviousElement = false,
  fireEvents = false,
) {
  let popover = topMostPopoverInList(list);
  while (popover) {
    hidePopover(popover, focusPreviousElement, fireEvents);
    popover = topMostPopoverInList(list);
  }
}

// https://html.spec.whatwg.org/#hide-popover-stack-until
function hidePopoverStackUntil(
  endpoint: Element | Document,
  set: Set<HTMLElement>,
  focusPreviousElement: boolean,
  fireEvents: boolean,
) {
  let repeatingHide = false;
  let hasRunOnce = false;
  // This deviates from the latest version of the spec, which has a bug:
  // https://github.com/whatwg/html/issues/11007
  while (repeatingHide || !hasRunOnce) {
    hasRunOnce = true;
    let lastToHide = null;
    let foundEndpoint = false;
    for (const popover of set) {
      if (popover === endpoint) {
        foundEndpoint = true;
      } else if (foundEndpoint) {
        lastToHide = popover;
        break;
      }
    }
    if (!lastToHide) return;
    while (getPopoverVisibilityState(lastToHide) === 'showing' && set.size) {
      hidePopover(lastSetElement(set), focusPreviousElement, fireEvents);
    }
    if (set.has(endpoint as HTMLElement) && lastSetElement(set) !== endpoint) {
      repeatingHide = true;
    }
    if (repeatingHide) {
      fireEvents = false;
    }
  }
}

// https://html.spec.whatwg.org/#hide-all-popovers-until
export function hideAllPopoversUntil(
  endpoint: Element | Document,
  focusPreviousElement: boolean,
  fireEvents: boolean,
) {
  const document = endpoint.ownerDocument || endpoint;
  if (endpoint instanceof Document) {
    return closeAllOpenPopovers(document, focusPreviousElement, fireEvents);
  }
  if (hintPopoverList.get(document)?.has(endpoint as HTMLElement)) {
    hidePopoverStackUntil(
      endpoint,
      hintPopoverList.get(document)!,
      focusPreviousElement,
      fireEvents,
    );
    return;
  }
  closeAllOpenPopoversInList(
    hintPopoverList.get(document) || new Set(),
    focusPreviousElement,
    fireEvents,
  );

  if (!autoPopoverList.get(document)?.has(endpoint as HTMLElement)) {
    return;
  }

  hidePopoverStackUntil(
    endpoint,
    autoPopoverList.get(document)!,
    focusPreviousElement,
    fireEvents,
  );
}

const popoverPointerDownTargets = new WeakMap<Document, HTMLElement>();
// https://html.spec.whatwg.org/#topmost-clicked-popover
export function lightDismissOpenPopovers(event: Event) {
  if (!event.isTrusted) return;
  // Composed path allows us to find the target within shadowroots
  const target = event.composedPath()[0] as HTMLElement;
  if (!target) return;
  // target evaluates to "document" in JSDOM, causing ownerDocument to be undefined
  const document = target.ownerDocument || target;
  const topMostPopover = topmostAutoOrHintPopover(document);
  if (!topMostPopover) return;
  const ancestor = topMostClickedPopover(target);
  if (ancestor && event.type === 'pointerdown') {
    popoverPointerDownTargets.set(document, ancestor);
  } else if (event.type === 'pointerup') {
    const sameTarget = popoverPointerDownTargets.get(document) === ancestor;
    popoverPointerDownTargets.delete(document);
    if (sameTarget) {
      hideAllPopoversUntil(ancestor || document, false, true);
    }
  }
}

const initialAriaExpandedValue = new WeakMap<
  HTMLButtonElement | HTMLInputElement,
  null | string
>();

function setInvokerAriaExpanded(
  el?: HTMLButtonElement | HTMLInputElement,
  force = false,
) {
  if (!el) return;
  if (!initialAriaExpandedValue.has(el)) {
    initialAriaExpandedValue.set(el, el.getAttribute('aria-expanded'));
  }
  const popover = el.popoverTargetElement;
  if (popover instanceof HTMLElement && popover.popover === 'auto') {
    el.setAttribute('aria-expanded', String(force));
  } else {
    const initialValue = initialAriaExpandedValue.get(el);
    if (!initialValue) {
      el.removeAttribute('aria-expanded');
    } else {
      el.setAttribute('aria-expanded', initialValue);
    }
  }
}
