export interface ToggleInit extends EventInit {
  oldState: string;
  newState: string;
}

const BaseEvent = globalThis.Event || class {};
export class ToggleEvent extends BaseEvent {
  public oldState: string;
  public newState: string;
  constructor(type: string, init: Partial<ToggleInit> = {}) {
    const eventInit: Partial<ToggleInit> = Object.assign({}, init);
    delete eventInit.oldState;
    delete eventInit.newState;
    super(type, eventInit);
    this.oldState = String(init.oldState || '');
    this.newState = String(init.newState || '');
  }
}

interface ToggleTask {
  timer: ReturnType<typeof setTimeout>;
  oldState: string;
}

const popoverToggleTaskQueue = new WeakMap<HTMLElement, ToggleTask>();

// https://html.spec.whatwg.org/multipage/popover.html#queue-a-popover-toggle-event-task
export function queuePopoverToggleEventTask(
  element: HTMLElement,
  oldState: string,
  newState: string,
) {
  // If an earlier `toggle` event is still pending, replace it with one event
  // that covers both changes.
  const pendingTask = popoverToggleTaskQueue.get(element);
  if (pendingTask) {
    clearTimeout(pendingTask.timer);
    oldState = pendingTask.oldState;
  }

  const timer = setTimeout(() => {
    // Clear this first, so a change made in a `toggle` listener gets its own
    // event.
    popoverToggleTaskQueue.delete(element);
    element.dispatchEvent(
      new ToggleEvent('toggle', {
        cancelable: false,
        oldState,
        newState,
      }),
    );
  }, 0);
  popoverToggleTaskQueue.set(element, { timer, oldState });
}
