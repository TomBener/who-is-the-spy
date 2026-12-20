import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import type { RoomState, Role } from '@spy/shared';
import Screen, { SectionTitle, WaitingNote } from '@/components/Screen';
import Button from '@/components/Button';
import Stamp from '@/components/Stamp';
import { socket } from '@/lib/socket';
import { joinNames } from '@/lib/names';
import { stepOf, useActionLock } from '@/lib/useActionLock';

interface Props {
  roomState: RoomState;
  isHost: boolean;
  selfId: string;
}

// Civilian reads "cleared" (paper); undercover / Mr.White are the catch (alert).
const roleTone: Record<Role, 'paper' | 'alert'> = {
  civilian: 'paper',
  undercover: 'alert',
  blank: 'alert',
};

export default function VoteResultScreen({ roomState, isHost, selfId }: Props) {
  const { t, i18n } = useTranslation();
  const { eliminated, players, pk, round } = roomState;
  const [advancing, runAdvance] = useActionLock(stepOf(roomState));

  const pkNames = pk
    ? joinNames(
        pk.map((id) => players.find((p) => p.id === id)?.name ?? '?'),
        i18n.language,
      )
    : '';

  // Who got votes, most first; the rest of the table goes on one line.
  // Players knocked out in earlier rounds had no part in this vote.
  const tally = players
    .filter((p) => p.votesReceived > 0)
    .sort((a, b) => b.votesReceived - a.votesReceived);
  const noVotes = players.filter((p) => p.alive && p.votesReceived === 0);
  const maxVotes = Math.max(1, ...tally.map((p) => p.votesReceived));

  return (
    <Screen
      kicker={t('common.round', { n: round })}
      title={t('voteResult.title')}
      actions={
        isHost ? (
          <Button
            onClick={() => runAdvance(() => socket.emit('phase:next'))}
            aria-disabled={advancing || undefined}
          >
            {t('voteResult.continue')}
          </Button>
        ) : (
          <WaitingNote>{t('common.waitingHost')}</WaitingNote>
        )
      }
    >
      <section className="panel flex flex-col items-center gap-4 rounded-sm px-5 py-7 text-center">
        {eliminated ? (
          <>
            <Stamp color={roleTone[eliminated.role]}>{t(`roles.${eliminated.role}`)}</Stamp>
            {/* Role only: the word stays secret until the game ends, or the
                spies and 白板 would learn the civilian word from it. */}
            <p className="text-2xl font-bold text-paper">
              {t('voteResult.eliminated', { name: eliminated.name })}
            </p>
          </>
        ) : pk ? (
          // Tied top vote: the tied players go to a PK runoff.
          <>
            <Stamp color="amber">{t('voteResult.pk')}</Stamp>
            <p className="max-w-[20rem] text-balance break-keep text-base text-paper-dim">
              {t('voteResult.pkBody', { names: pkNames })}
            </p>
          </>
        ) : (
          // No elimination this round: nobody voted, or the runoff tied again.
          <>
            <Stamp color="paper">{t('voteResult.tie')}</Stamp>
            <p className="max-w-[20rem] text-balance text-base text-paper-dim">
              {t('voteResult.tieBody')}
            </p>
          </>
        )}
      </section>

      {/* Vote tally */}
      <section>
        <SectionTitle>{t('voteResult.tally')}</SectionTitle>
        {tally.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {tally.map((p, i) => {
              const out = p.id === eliminated?.playerId;
              return (
                <li key={p.id} className="flex min-h-[40px] items-center gap-3">
                  <span
                    className={clsx(
                      'w-24 shrink-0 truncate text-base',
                      out ? 'text-alert line-through decoration-alert/60' : 'text-paper',
                    )}
                    title={p.name}
                  >
                    {p.name}
                    {p.id === selfId && <span className="sr-only"> ({t('common.you')})</span>}
                  </span>
                  <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-noir-800">
                    <span
                      className={clsx(
                        'progress-fill block h-full motion-safe:animate-grow-x',
                        out ? 'bg-alert' : 'bg-amber',
                      )}
                      style={{
                        transform: `scaleX(${p.votesReceived / maxVotes})`,
                        animationDelay: `${120 + i * 40}ms`,
                      }}
                    />
                  </span>
                  <span className="w-6 shrink-0 text-right font-mono text-base font-bold tabular-nums text-paper">
                    {p.votesReceived}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {noVotes.length > 0 && (
          <p className="mt-2 text-balance break-keep text-sm text-paper-faint">
            {t('voteResult.noVotes', {
              names: joinNames(
                noVotes.map((p) => p.name),
                i18n.language,
              ),
            })}
          </p>
        )}
      </section>
    </Screen>
  );
}
