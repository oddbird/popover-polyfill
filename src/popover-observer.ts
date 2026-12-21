import {
  hasShowingPopovers,
  hideOrDrop,
  isShadowRoot,
  popoverStateFromAttribute,
  setPopoverChangeFlusher,
  showingPopovers,
  shownPopoverState,
  visibilityState,
} from './popover-helpers.js';

// Native popover hides an open popover when it leaves the document
// (https://html.spec.whatwg.org/#html-element-removing-steps), and when its
// `popover` attribute changes state (the HTML attribute change steps in
// https://html.spec.whatwg.org/multipage/infrastructure.html). The polyfill
// cannot run at that moment, so one observer records these changes, and
// public popover calls flush the records first.

let observer: MutationObserver | null = null;

function isShowing(element: HTMLElement) {
  return visibilityState.get(element) === 'showing';
}

// Maps each shadow-including inclusive ancestor of a showing popover in
// `document` to the popovers below it. Built once per batch of records, so
// the cost of a removal does not grow with the number of open popovers.
function showingPopoversByAncestor(document: Document) {
  const byAncestor = new Map<Node, HTMLElement[]>();
  for (const popover of showingPopovers(document)) {
    let current: Node | null = popover;
    while (current) {
      const popovers = byAncestor.get(current);
      if (popovers) popovers.push(popover);
      else byAncestor.set(current, [popover]);
      current = isShadowRoot(current) ? current.host : current.parentNode;
    }
  }
  return byAncestor;
}

function processRecords(records: MutationRecord[]) {
  // Removals and attribute changes only matter for showing popovers.
  if (!records.length || !hasShowingPopovers()) return;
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
  const ancestorsByDocument = new Map<Document, Map<Node, HTMLElement[]>>();
  records.forEach((record, i) => {
    if (record.type === 'attributes') {
      const target = record.target as HTMLElement;
      if (
        isShowing(target) &&
        popoverStateFromAttribute(newValues[i]) !==
          shownPopoverState.get(target)
      ) {
        hideOrDrop(target, true, true);
      }
      return;
    }
    if (!record.removedNodes.length) return;
    // The removed node can be in another document by now, so use the
    // document of the parent it was removed from.
    const parent = record.target;
    const document = parent.ownerDocument || (parent as Document);
    let byAncestor = ancestorsByDocument.get(document);
    if (!byAncestor) {
      byAncestor = showingPopoversByAncestor(document);
      ancestorsByDocument.set(document, byAncestor);
    }
    for (const removed of record.removedNodes) {
      for (const popover of byAncestor.get(removed) || []) {
        if (isShowing(popover)) hideOrDrop(popover, false, false);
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
