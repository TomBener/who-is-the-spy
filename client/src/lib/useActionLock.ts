import { useEffect, useRef, useState } from 'react';

const UNLOCK_AFTER_MS = 2500;

/**
 * Guards a host action that moves the game on ("next speaker", "continue").
 * After one tap the action is ignored until `step` changes (the server moved
 * on), so a double tap on a slow connection can't skip a speaker or a screen.
 * If the server never answers, it unlocks again after 2.5 s.
 */
export function useActionLock(step: string) {
  // The ref blocks a second tap at once, even before React re-renders; the
  // state only drives aria-disabled.
  const lockedStep = useRef<string | null>(null);
  const [, setRenderTick] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const locked = lockedStep.current === step;

  const run = (action: () => void) => {
    if (lockedStep.current === step) return;
    lockedStep.current = step;
    setRenderTick((n) => n + 1);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      lockedStep.current = null;
      setRenderTick((n) => n + 1);
    }, UNLOCK_AFTER_MS);
    action();
  };

  return [locked, run] as const;
}

/** Changes whenever the server moves the game on by one step. */
export function stepOf(state: {
  phase: string;
  round: number;
  currentSpeaker: number;
  pk: string[] | null;
}): string {
  return `${state.phase}|${state.round}|${state.currentSpeaker}|${state.pk?.join(',') ?? ''}`;
}
