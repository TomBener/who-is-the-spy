import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import type { RoomState, SecretAssignment } from '@spy/shared';
import Screen from '@/components/Screen';
import Card from '@/components/Card';
import Button from '@/components/Button';
import WordPeek from '@/components/WordPeek';
import { socket } from '@/lib/socket';

interface Props {
  roomState: RoomState;
  secret: SecretAssignment | null;
  isHost: boolean;
  selfId: string;
}

function initial(name: string): string {
  const ch = Array.from(name.trim())[0] ?? '?';
  return /[a-zA-Z]/.test(ch) ? ch.toUpperCase() : ch;
}

export default function VoteScreen({ roomState, secret, isHost, selfId }: Props) {
  const { t } = useTranslation();
  const { players, pk } = roomState;

  const me = players.find((p) => p.id === selfId);
  const amAlive = !!me?.alive;
  // In a PK runoff only the tied players can be voted for.
  const candidates = players.filter(
    (p) => p.alive && p.id !== selfId && (!pk || pk.includes(p.id)),
  );

  const votedCount = players.filter((p) => p.alive && p.hasVoted).length;
  const aliveCount = players.filter((p) => p.alive).length;

  // Local lock: server doesn't echo *who* you picked, so remember it client-side.
  // A vote that hasn't reached the server is re-sent after a reconnect
  // (see lib/socket.ts), so holding the lock while it's in flight is safe.
  // App remounts this screen per ballot (key), which resets the lock.
  const [picked, setPicked] = useState<string | null>(null);
  // If the person we picked left the room, the server voids that vote: pick again.
  useEffect(() => {
    if (picked && !candidates.some((p) => p.id === picked)) setPicked(null);
  }, [picked, candidates]);

  const locked = picked !== null || (amAlive && !!me?.hasVoted);

  // "Tally now" ends the vote for everyone, so it takes two taps while
  // some votes are still missing: the first only arms it for a few seconds.
  const missing = aliveCount - votedCount;
  const [tallyArmed, setTallyArmed] = useState(false);
  const disarmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (disarmTimer.current) clearTimeout(disarmTimer.current);
  }, []);
  const tallyNow = () => {
    if (missing > 0 && !tallyArmed) {
      setTallyArmed(true);
      disarmTimer.current = setTimeout(() => setTallyArmed(false), 4000);
      return;
    }
    if (disarmTimer.current) clearTimeout(disarmTimer.current);
    setTallyArmed(false);
    socket.emit('phase:next');
  };

  const castVote = (targetId: string) => {
    if (locked || !amAlive) return;
    setPicked(targetId);
    socket.emit('game:vote', { targetId });
  };

  const pickedName = picked
    ? players.find((p) => p.id === picked)?.name
    : undefined;

  return (
    <Screen>
      <div className="flex items-center justify-between">
        <span className="label">// {t('vote.title')}</span>
        <span className="label tabular-nums text-paper-faint">
          {votedCount}/{aliveCount}
        </span>
      </div>
      <p className="label normal-case text-paper-dim">
        {!amAlive
          ? t('vote.cantVote')
          : pk
            ? t('vote.pkInstruction')
            : t('vote.instruction')}
      </p>

      {/* Suspect lineup */}
      <div className="grid grid-cols-2 gap-2.5">
        {candidates.map((p) => {
          const isPicked = picked === p.id;
          return (
            <button
              key={p.id}
              type="button"
              disabled={locked || !amAlive}
              onClick={() => castVote(p.id)}
              className={clsx(
                'no-select panel flex flex-col items-center gap-2 rounded-sm p-4 transition active:translate-y-px',
                isPicked && 'border-amber bg-noir-800',
                (locked || !amAlive) && !isPicked && 'opacity-45',
              )}
            >
              <span
                className={clsx(
                  'grid h-12 w-12 place-items-center border font-mono text-xl font-bold',
                  isPicked ? 'border-amber text-amber' : 'border-noir-600 text-paper',
                )}
              >
                {initial(p.name)}
              </span>
              <span
                className={clsx(
                  'w-full truncate text-center text-sm',
                  isPicked ? 'font-bold text-amber' : 'text-paper',
                )}
              >
                {p.name}
              </span>
            </button>
          );
        })}
      </div>

      {/* Status */}
      <Card className="text-center">
        {locked && amAlive ? (
          <p className="label text-amber">
            {pickedName
              ? t('vote.youVoted', { name: pickedName })
              : t('vote.locked')}
          </p>
        ) : !amAlive ? (
          <p className="text-sm text-paper-dim">{t('vote.cantVote')}</p>
        ) : (
          <p className="text-sm text-paper-dim">{t('vote.tapToVote')}</p>
        )}
        <p className="label mt-2 normal-case tabular-nums text-paper-faint">
          {t('vote.progress', { voted: votedCount, total: aliveCount })}
        </p>
        {locked && amAlive && (
          <p className="label mt-1 normal-case text-paper-faint">{t('vote.waiting')}</p>
        )}
      </Card>

      <WordPeek secret={secret} />

      {isHost && (
        <Button variant={tallyArmed ? 'primary' : 'secondary'} onClick={tallyNow}>
          {tallyArmed && missing > 0
            ? t('vote.tallyConfirm', { count: missing })
            : t('vote.tallyNow')}
        </Button>
      )}
    </Screen>
  );
}
