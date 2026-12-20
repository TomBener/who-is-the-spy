import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import type { RoomState, SecretAssignment } from '@spy/shared';
import Screen, { SectionTitle } from '@/components/Screen';
import Button from '@/components/Button';
import WordPeek from '@/components/WordPeek';
import { socket } from '@/lib/socket';
import { stepOf, useActionLock } from '@/lib/useActionLock';

interface Props {
  roomState: RoomState;
  secret: SecretAssignment | null;
  isHost: boolean;
  selfId: string;
}

/** Visual-only countdown for one speaker; remounted per speaker. */
function SpeakerTimer({ total }: { total: number }) {
  const { t } = useTranslation();
  const [remaining, setRemaining] = useState(total);
  useEffect(() => {
    const id = setInterval(() => setRemaining((r) => (r > 0 ? r - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, []);
  const up = remaining <= 0;

  return (
    <div className="mt-5 w-full">
      <div className={clsx('h-1.5 w-full overflow-hidden rounded-full', up ? 'bg-alert/40' : 'bg-noir-700')}>
        <div
          className={clsx('timer-fill h-full', up ? 'bg-alert' : 'bg-amber')}
          style={{ transform: `scaleX(${remaining / total})` }}
        />
      </div>
      <p className={clsx('mt-2 text-sm tabular-nums', up ? 'text-alert' : 'text-paper-dim')}>
        {up ? t('describe.timeUp') : t('describe.timeLeft', { seconds: remaining })}
      </p>
    </div>
  );
}

export default function DescribeScreen({ roomState, secret, isHost, selfId }: Props) {
  const { t } = useTranslation();
  const { speakingOrder, currentSpeaker, players, config, round, pk } = roomState;
  const [advancing, runAdvance] = useActionLock(stepOf(roomState));

  const byId = new Map(players.map((p) => [p.id, p]));
  const currentId = speakingOrder[currentSpeaker];
  const currentPlayer = currentId ? byId.get(currentId) : undefined;
  const isMyTurn = currentId === selfId;
  const isLastSpeaker = currentSpeaker >= speakingOrder.length - 1;

  return (
    <Screen
      kicker={t('common.round', { n: round })}
      aside={`${Math.min(currentSpeaker + 1, speakingOrder.length)} / ${speakingOrder.length}`}
      title={pk ? t('describe.pkTitle') : t('describe.title')}
      subtitle={pk ? t('describe.pkHint') : undefined}
      actions={
        isHost ? (
          <Button
            onClick={() => runAdvance(() => socket.emit('phase:next'))}
            aria-disabled={advancing || undefined}
          >
            {isLastSpeaker ? t('describe.goToVote') : t('describe.nextSpeaker')}
          </Button>
        ) : undefined
      }
    >
      {/* Now speaking */}
      <section
        className={clsx(
          'panel flex flex-col items-center rounded-sm px-5 py-6 text-center transition-colors duration-150',
          isMyTurn && 'border-amber motion-safe:animate-turn-flare',
        )}
      >
        {/* Announces each new speaker (the timer stays outside: it would
            be read out every second). */}
        <div aria-live="polite" className="flex max-w-full flex-col items-center">
          <p className="text-sm text-paper-dim">{t('describe.now')}</p>
          {/* Keyed by speaker: each new name slides in. */}
          <p
            key={currentId}
            className="mt-1 max-w-full break-words text-[2.5rem] font-extrabold leading-tight text-amber motion-safe:animate-rise-in motion-reduce:animate-fade-in"
          >
            {currentPlayer?.name ?? '—'}
          </p>
          {isMyTurn && (
            <p className="mt-3 rounded-sm bg-amber-fill px-3 py-1 text-sm font-semibold text-on-amber">
              {t('describe.youAreUp')}
            </p>
          )}
        </div>
        {config.descriptionTimer > 0 && (
          <SpeakerTimer key={`${round}|${currentSpeaker}`} total={config.descriptionTimer} />
        )}
      </section>

      <WordPeek secret={secret} />

      {/* Speaking order */}
      <section>
        <SectionTitle>{t('describe.order')}</SectionTitle>
        <ol className="flex flex-col gap-1">
          {speakingOrder.map((id, idx) => {
            const p = byId.get(id);
            if (!p) return null;
            const isCurrent = idx === currentSpeaker;
            const isDone = idx < currentSpeaker;
            const isNext = idx === currentSpeaker + 1;
            return (
              <li
                key={id}
                aria-current={isCurrent ? 'step' : undefined}
                className={clsx(
                  'flex min-h-[44px] items-center gap-3 rounded-sm px-3 transition-colors duration-150',
                  isCurrent ? 'bg-noir-800' : 'bg-transparent',
                )}
              >
                <span
                  className={clsx(
                    'w-5 shrink-0 font-mono text-xs tabular-nums',
                    isCurrent ? 'text-amber' : 'text-paper-faint',
                  )}
                >
                  {idx + 1}
                </span>
                <span
                  className={clsx(
                    'min-w-0 flex-1 truncate',
                    isCurrent ? 'font-semibold text-amber' : isDone ? 'text-paper-faint' : 'text-paper',
                  )}
                >
                  {p.name}
                  {id === selfId && (
                    <span className="font-normal text-paper-dim"> · {t('common.you')}</span>
                  )}
                </span>
                <span
                  className={clsx(
                    'shrink-0 text-sm',
                    isCurrent ? 'text-amber' : 'text-paper-faint',
                  )}
                >
                  {isDone ? (
                    <span className="inline-flex items-center gap-1">
                      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                        <path d="M3 8.5l3.2 3.2L13 4.5" />
                      </svg>
                      {t('describe.done')}
                    </span>
                  ) : isCurrent ? (
                    t('describe.now')
                  ) : isNext ? (
                    t('describe.upNext')
                  ) : null}
                </span>
              </li>
            );
          })}
        </ol>
      </section>
    </Screen>
  );
}
