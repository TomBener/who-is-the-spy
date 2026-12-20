import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import type { Role, RoomState } from '@spy/shared';
import Screen from '@/components/Screen';
import Card from '@/components/Card';
import Button from '@/components/Button';
import Stamp from '@/components/Stamp';
import { socket } from '@/lib/socket';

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
    <Screen center>
      <Card className="flex flex-col items-center gap-4 text-center">
        <Stamp color={civiliansWin ? 'amber' : 'alert'} className="animate-stamp-in text-base">
          结案 · CASE CLOSED
        </Stamp>
        <h2
          className={clsx(
            'text-3xl font-extrabold tracking-[0.06em]',
            civiliansWin ? 'text-paper' : 'text-alert',
          )}
        >
          {civiliansWin ? t('result.civiliansWin') : t('result.undercoverWin')}
        </h2>
        <p className="text-sm text-paper-dim">
          {civiliansWin
            ? t('result.civiliansWinBody')
            : blankComeback
              ? t('result.blankWinBody')
              : t('result.undercoverWinBody')}
        </p>
      </Card>

      {revealWords && (
        <Card>
          <h3 className="label mb-3 text-center text-paper">{t('result.words')}</h3>
          <div className="grid grid-cols-2 gap-px bg-noir-700">
            <div className="bg-noir-850 p-4 text-center">
              <p className="label text-paper-faint">{t('result.civilianWord')}</p>
              <p className="mt-2 break-all font-mono text-lg font-bold text-paper">
                {revealWords.civilian}
              </p>
            </div>
            <div className="bg-noir-850 p-4 text-center">
              <p className="label text-alert/80">{t('result.undercoverWord')}</p>
              <p className="mt-2 break-all font-mono text-lg font-bold text-alert">
                {revealWords.undercover}
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Who was who — the whole point of the reveal, especially when the
          undercover won and was never voted out. */}
      {roster.length > 0 && (
        <Card>
          <h3 className="label mb-3 text-center text-paper">{t('result.roles')}</h3>
          <ul className="flex flex-col">
            {roster.map((p) => (
              <li
                key={p.id}
                className="flex items-center gap-3 border-b border-noir-700 px-1 py-2 last:border-b-0"
              >
                <span
                  className={clsx(
                    'flex-1 truncate text-sm',
                    p.alive ? 'text-paper' : 'text-paper-faint line-through',
                  )}
                >
                  {p.name}
                  {p.id === selfId && ` · ${t('common.you')}`}
                </span>
                <span
                  className={clsx(
                    'label shrink-0 border px-1.5 py-0.5 leading-none',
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
        </Card>
      )}

      {isHost ? (
        <Button onClick={() => socket.emit('game:restart')}>
          {t('result.playAgain')}
        </Button>
      ) : (
        <p className="label text-center normal-case text-paper-faint">{t('common.waitingHost')}</p>
      )}
    </Screen>
  );
}
