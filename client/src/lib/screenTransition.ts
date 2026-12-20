import { flushSync } from 'react-dom';
import type { RoomState } from '@spy/shared';

/**
 * Which screen a room state shows. A change of key is a "screen change":
 * it cross-fades, scrolls to the top and moves focus to the new title.
 * Updates inside one screen (votes coming in, the next speaker) are not.
 */
export function screenKey(state: RoomState | null): string {
  if (!state) return 'home';
  switch (state.phase) {
    case 'lobby':
    case 'ended':
      return state.phase;
    case 'vote':
    case 'describe':
      // A PK runoff is a new step of the same round.
      return `${state.phase}|${state.round}|${state.pk?.join(',') ?? ''}`;
    default:
      return `${state.phase}|${state.round}`;
  }
}

type TransitionDoc = Document & {
  startViewTransition?: (update: () => void) => unknown;
};

/** True when screen changes cross-fade (View Transitions API, motion allowed). */
function canAnimate(): boolean {
  const doc = document as TransitionDoc;
  return (
    typeof doc.startViewTransition === 'function' &&
    document.visibilityState === 'visible' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Browsers without View Transitions fade new screens in with CSS instead. */
export const cssScreenFade =
  typeof document !== 'undefined' &&
  typeof (document as TransitionDoc).startViewTransition !== 'function';

/** Store updates waiting for a transition to take its "before" snapshot. */
let queue: Array<() => void> | null = null;

/**
 * Apply a store update. If it changes the screen and the browser supports
 * View Transitions, the update runs inside one, so the old screen fades out
 * while the new one rises in. Updates that arrive while a transition is
 * waiting are queued behind it, so they are applied in order.
 */
export function applyUpdate(update: () => void, changesScreen: boolean): void {
  if (queue) {
    queue.push(update);
    return;
  }
  if (!changesScreen || !canAnimate()) {
    update();
    return;
  }
  queue = [update];
  const run = () => {
    const pending = queue ?? [];
    queue = null;
    // Render synchronously so the "after" snapshot shows the new screen.
    flushSync(() => {
      for (const fn of pending) fn();
    });
  };
  try {
    (document as TransitionDoc).startViewTransition!(run);
  } catch {
    run();
  }
}
