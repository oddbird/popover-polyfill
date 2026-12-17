export interface ToggleInit extends EventInit {
  oldState: string;
  newState: string;
  source: Element | null;
}

const ShadowRootClass = globalThis.ShadowRoot;

// https://dom.spec.whatwg.org/#retarget
// Moves `node` up to shadow hosts until `target` can see it, so a listener
// outside a shadow root gets the host, not an element inside the shadow root.
function retarget(node: Element | null, target: unknown): Element | null {
  while (node && ShadowRootClass) {
    const root = node.getRootNode();
    if (!(root instanceof ShadowRootClass)) return node;
    if (
      target instanceof Node &&
      isShadowIncludingInclusiveAncestor(root, target)
    )
      return node;
    node = root.host;
  }
  return node;
}

function isShadowIncludingInclusiveAncestor(ancestor: Node, node: Node) {
  let current: Node | null = node;
  while (current) {
    if (current === ancestor) return true;
    current =
      current.parentNode ||
      (ShadowRootClass && current instanceof ShadowRootClass
        ? current.host
        : null);
  }
  return false;
}

const eventSources = new WeakMap<object, Element | null>();

const BaseEvent = globalThis.Event || class {};
export class ToggleEvent extends BaseEvent {
  public oldState: string;
  public newState: string;
  constructor(type: string, init: Partial<ToggleInit> = {}) {
    const eventInit: Partial<ToggleInit> = Object.assign({}, init);
    delete eventInit.oldState;
    delete eventInit.newState;
    delete eventInit.source;
    super(type, eventInit);
    this.oldState = String(init.oldState || '');
    this.newState = String(init.newState || '');
    if (init.source != null && !(init.source instanceof Element)) {
      throw new TypeError(
        "Failed to construct 'ToggleEvent': member source is not of type Element.",
      );
    }
    eventSources.set(this, init.source ?? null);
  }

  get source(): Element | null {
    return retarget(
      eventSources.get(this) ?? null,
      (this as unknown as Event).currentTarget,
    );
  }
}

const popoverToggleTaskQueue = new WeakMap<HTMLElement, unknown>();
export function queuePopoverToggleEventTask(
  element: HTMLElement,
  oldState: string,
  newState: string,
  source: Element | null = null,
) {
  popoverToggleTaskQueue.set(
    element,
    setTimeout(() => {
      if (!popoverToggleTaskQueue.has(element)) return;
      element.dispatchEvent(
        new ToggleEvent('toggle', {
          cancelable: false,
          oldState,
          newState,
          source,
        }),
      );
    }, 0),
  );
}
