import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import type { Role, RoomState } from '@spy/shared';
import Screen, { SectionTitle, WaitingNote } from '@/components/Screen';
import Button from '@/components/Button';
import Stamp from '@/components/Stamp';
import { socket } from '@/lib/socket';
import { stepOf, useActionLock } from '@/lib/useActionLock';

interface Props {
  roomState: RoomState;
  isHost: boolean;
  selfId: string;
}

// Spies first, then 白板, then civilians.
const roleOrder: Record<Role, number> = { undercover: 0, blank: 1, civilian: 2 };

export default function ResultScreen({ roomState, isHost, selfId }: Props) {
  const { t } = useTranslation();
  const { winner, revealWords, eliminated, revealRoles, players } = roomState;
  const [restarting, runRestart] = useActionLock(stepOf(roomState));

  const roster = revealRoles
    ? players
        .filter((p) => revealRoles[p.id])
        .map((p) => ({ ...p, role: revealRoles[p.id]! }))
        .sort((a, b) => roleOrder[a.role] - roleOrder[b.role])
    : [];

  const civiliansWin = winner === 'civilians';
  // If an eliminated 白板 ended the game, they pulled off the comeback.
  const blankComeback = winner === 'undercover' && eliminated?.role === 'blank';

  return (
    <Screen
      actions={
        isHost ? (
          <Button
            onClick={() => runRestart(() => socket.emit('game:restart'))}
            aria-disabled={restarting || undefined}
          >
            {t('result.playAgain')}
          </Button>
        ) : (
          <WaitingNote>{t('common.waitingHost')}</WaitingNote>
        )
      }
    >
      <section className="flex flex-col items-center gap-4 pb-2 pt-4 text-center">
        <Stamp color={civiliansWin ? 'amber' : 'alert'}>{t('result.stamp')}</Stamp>
        <h2
          data-screen-title
          tabIndex={-1}
          className={clsx(
            'text-[2.25rem] font-extrabold leading-tight',
            civiliansWin ? 'text-paper' : 'text-alert',
          )}
        >
          {civiliansWin ? t('result.civiliansWin') : t('result.undercoverWin')}
        </h2>
        <p className="max-w-[20rem] text-base text-paper-dim">
          {civiliansWin
            ? t('result.civiliansWinBody')
            : blankComeback
              ? t('result.blankWinBody')
              : t('result.undercoverWinBody')}
        </p>
      </section>

      {revealWords && (
        <section>
          <SectionTitle>{t('result.words')}</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            <div className="panel rounded-sm px-4 py-4 text-center">
              <p className="text-sm text-paper-dim">{t('result.civilianWord')}</p>
              <p className="mt-1.5 break-all text-xl font-bold text-paper">{revealWords.civilian}</p>
            </div>
            <div className="panel rounded-sm border-alert/50 px-4 py-4 text-center">
              <p className="text-sm text-alert">{t('result.undercoverWord')}</p>
              <p className="mt-1.5 break-all text-xl font-bold text-alert">{revealWords.undercover}</p>
            </div>
          </div>
        </section>
      )}

      {/* Who was who — the whole point of the reveal, especially when the
          undercover won and was never voted out. */}
      {roster.length > 0 && (
        <section>
          <SectionTitle>{t('result.roles')}</SectionTitle>
          <ul className="flex flex-col">
            {roster.map((p) => (
              <li
                key={p.id}
                className="flex min-h-[44px] items-center gap-3 border-b border-noir-800 last:border-b-0"
              >
                <span className="min-w-0 flex-1 truncate">
                  <span className={p.alive ? 'text-paper' : 'text-paper-faint line-through'}>
                    {p.name}
                  </span>
                  {p.id === selfId && <span className="text-paper-dim"> · {t('common.you')}</span>}
                </span>
                {!p.alive && <span className="shrink-0 text-sm text-paper-faint">{t('common.out')}</span>}
                <span
                  className={clsx(
                    'shrink-0 rounded-sm border px-2 py-0.5 text-sm',
                    p.role === 'civilian'
                      ? 'border-noir-600 text-paper-dim'
                      : 'border-alert/60 text-alert',
                  )}
                >
                  {t(`roles.${p.role}`)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Screen>
  );
}
