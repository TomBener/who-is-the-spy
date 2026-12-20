import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import type { RoomState, SecretAssignment } from '@spy/shared';
import Screen, { WaitingNote } from '@/components/Screen';
import Button from '@/components/Button';
import WordPeek from '@/components/WordPeek';
import { socket } from '@/lib/socket';
import { joinNames } from '@/lib/names';
import { stepOf, useActionLock } from '@/lib/useActionLock';

interface Props {
  roomState: RoomState;
  secret: SecretAssignment | null;
  isHost: boolean;
  selfId: string;
}

function Check({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
      <path d="M3 8.5l3.2 3.2L13 4.5" />
    </svg>
  );
}

export default function VoteScreen({ roomState, secret, isHost, selfId }: Props) {
  const { t, i18n } = useTranslation();
  const { players, pk, round } = roomState;
  const [, runTally] = useActionLock(stepOf(roomState));

  const me = players.find((p) => p.id === selfId);
  const amAlive = !!me?.alive;
  // In a PK runoff only the tied players can be voted for.
  const candidates = players.filter(
    (p) => p.alive && p.id !== selfId && (!pk || pk.includes(p.id)),
  );

  const alive = players.filter((p) => p.alive);
  const votedCount = alive.filter((p) => p.hasVoted).length;
  const notVoted = alive.filter((p) => !p.hasVoted);

  // Two steps, because a vote can't be taken back: tap a name to select it,
  // then confirm in the bar. `picked` is the vote we sent; the server doesn't
  // echo *who* you picked, so it's remembered here. A vote that hasn't reached
  // the server is re-sent after a reconnect (see lib/socket.ts), so holding
  // the lock while it's in flight is safe. App remounts this screen per
  // ballot (key), which resets both.
  const [selected, setSelected] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  // If the person we chose left the room, the server voids that vote: pick again.
  useEffect(() => {
    if (picked && !candidates.some((p) => p.id === picked)) setPicked(null);
    if (selected && !candidates.some((p) => p.id === selected)) setSelected(null);
  }, [picked, selected, candidates]);

  const locked = picked !== null || (amAlive && !!me?.hasVoted);
  const canVote = amAlive && !locked;

  const confirmVote = () => {
    if (!canVote || !selected) return;
    setPicked(selected);
    socket.emit('game:vote', { targetId: selected });
  };

  // "Tally now" ends the vote for everyone, so it takes two taps while
  // some votes are still missing: the first only arms it for a few seconds.
  const missing = notVoted.length;
  const [tallyArmed, setTallyArmed] = useState(false);
  const disarmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (disarmTimer.current) clearTimeout(disarmTimer.current);
    },
    [],
  );
  const tallyNow = () => {
    if (missing > 0 && !tallyArmed) {
      setTallyArmed(true);
      disarmTimer.current = setTimeout(() => setTallyArmed(false), 4000);
      return;
    }
    if (disarmTimer.current) clearTimeout(disarmTimer.current);
    setTallyArmed(false);
    runTally(() => socket.emit('phase:next'));
  };

  const nameOf = (id: string | null) => (id ? players.find((p) => p.id === id)?.name : undefined);
  const chosen = picked ?? selected;

  return (
    <Screen
      kicker={t('common.round', { n: round })}
      aside={t('vote.progress', { voted: votedCount, total: alive.length })}
      title={pk ? t('vote.pkTitle') : t('vote.title')}
      subtitle={!amAlive ? t('vote.cantVote') : pk ? t('vote.pkInstruction') : t('vote.instruction')}
      actions={
        canVote ? (
          <Button onClick={confirmVote} disabled={!selected}>
            {selected ? t('vote.confirm', { name: nameOf(selected) }) : t('vote.pickFirst')}
          </Button>
        ) : isHost ? (
          <Button variant={tallyArmed ? 'primary' : 'secondary'} onClick={tallyNow}>
            {tallyArmed && missing > 0
              ? t('vote.tallyConfirm', { count: missing })
              : t('vote.tallyNow')}
          </Button>
        ) : (
          <WaitingNote>{t('vote.waiting')}</WaitingNote>
        )
      }
    >
      {/* Suspect lineup */}
      <div className="grid grid-cols-2 gap-2">
        {candidates.map((p) => {
          const isChosen = chosen === p.id;
          return (
            <button
              key={p.id}
              type="button"
              disabled={!canVote}
              aria-pressed={isChosen}
              onClick={() => setSelected(p.id)}
              className={clsx(
                'no-select flex min-h-[60px] min-w-0 items-center gap-2 rounded-sm border px-4 py-3 text-left transition-[color,background-color,border-color,opacity] duration-150',
                isChosen
                  ? 'border-amber bg-amber/10 text-amber'
                  : 'border-noir-700 bg-noir-900 text-paper hover:border-noir-500 active:bg-noir-800',
                !canVote && !isChosen && 'opacity-40',
              )}
            >
              <span className="min-w-0 flex-1 truncate text-lg font-semibold">{p.name}</span>
              {isChosen && <Check className="h-5 w-5 shrink-0" />}
            </button>
          );
        })}
      </div>

      {/* Status */}
      <div className="flex flex-col gap-1.5" aria-live="polite">
        {locked && amAlive && (
          <p className="flex items-center gap-2 text-base font-medium text-amber">
            <Check className="h-4 w-4 shrink-0" />
            {picked ? t('vote.youVoted', { name: nameOf(picked) }) : t('vote.locked')}
          </p>
        )}
        {missing > 0 && (
          <p className="text-balance break-keep text-sm text-paper-faint">
            {t('vote.notVotedYet', {
              names: joinNames(
                notVoted.map((p) => p.name),
                i18n.language,
              ),
            })}
          </p>
        )}
      </div>

      <WordPeek secret={secret} />
    </Screen>
  );
}
