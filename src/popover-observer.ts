import {
  hidePopover,
  popoverStateFromAttribute,
  setPopoverChangeFlusher,
  showingPopovers,
  shownPopoverState,
  visibilityState,
} from './popover-helpers.js';

// Native popover hides an open popover when it leaves the document
// (https://html.spec.whatwg.org/#html-element-removing-steps), and when its
// `popover` attribute changes state (the attribute change steps in
// https://html.spec.whatwg.org/#the-popover-attribute). The polyfill cannot
// run at that moment, so one observer records these changes, and public
// popover calls flush the records first.

let observer: MutationObserver | null = null;

function isShowing(element: HTMLElement) {
  return visibilityState.get(element) === 'showing';
}

// True if `ancestor` is `node` or a shadow-including ancestor of it.
function isShadowIncludingInclusiveAncestor(ancestor: Node, node: Node) {
  let current: Node | null = node;
  while (current) {
    if (current === ancestor) return true;
    current = current instanceof ShadowRoot ? current.host : current.parentNode;
  }
  return false;
}

function processRecords(records: MutationRecord[]) {
  if (!records.length) return;
  // The new value of each attribute record is the old value of the next
  // record for the same element, or the current value for the last one.
  const newValues: (string | null)[] = [];
  const latest = new Map<Node, string | null>();
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const record = records[i];
    if (record.type !== 'attributes') continue;
    const target = record.target as HTMLElement;
    newValues[i] = latest.has(target)
      ? latest.get(target)!
      : target.getAttribute('popover');
    latest.set(target, record.oldValue);
  }
  records.forEach((record, i) => {
    if (record.type === 'attributes') {
      const target = record.target as HTMLElement;
      if (
        isShowing(target) &&
        popoverStateFromAttribute(newValues[i]) !==
          shownPopoverState.get(target)
      ) {
        hidePopover(target, true, true);
      }
      return;
    }
    // The removed node can be in another document by now, so use the
    // document of the parent it was removed from.
    const parent = record.target;
    const document = parent.ownerDocument || (parent as Document);
    const showing = showingPopovers(document);
    if (!showing.length) return;
    for (const removed of record.removedNodes) {
      for (const popover of showing) {
        if (
          isShowing(popover) &&
          isShadowIncludingInclusiveAncestor(removed, popover)
        ) {
          hidePopover(popover, false, false);
        }
      }
    }
  });
}

export function observePopoverRoot(root: Document | ShadowRoot) {
  if (typeof MutationObserver === 'undefined') return;
  if (!observer) {
    observer = new MutationObserver(processRecords);
    setPopoverChangeFlusher(flushPopoverChanges);
  }
  observer.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['popover'],
    attributeOldValue: true,
  });
}

export function flushPopoverChanges() {
  if (observer) processRecords(observer.takeRecords());
}
