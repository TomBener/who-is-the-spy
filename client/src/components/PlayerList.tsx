import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import type { PublicPlayer } from '@spy/shared';

interface PlayerListProps {
  players: PublicPlayer[];
  /** Outlines the player's own tag. */
  selfId: string;
}

/**
 * Lobby roster: two columns of name tags. The dot shows whether the player is
 * online; your own tag has an amber outline.
 */
export default function PlayerList({ players, selfId }: PlayerListProps) {
  const { t } = useTranslation();

  return (
    <ul className="grid grid-cols-2 gap-2">
      {players.map((p) => {
        const isSelf = p.id === selfId;
        return (
          <li
            key={p.id}
            title={p.name}
            className={clsx(
              'flex min-h-[48px] min-w-0 items-center gap-2.5 rounded-sm border px-3 py-2',
              isSelf ? 'border-amber/60 bg-noir-850' : 'border-noir-700 bg-noir-900',
            )}
          >
            <span
              className={clsx(
                'h-2 w-2 shrink-0 rounded-full',
                p.connected ? 'bg-amber' : 'border border-paper-faint',
              )}
              title={p.connected ? 'online' : 'offline'}
            />
            <span className={clsx('min-w-0 flex-1 truncate', p.connected ? 'text-paper' : 'text-paper-dim')}>
              {p.name}
              {isSelf && <span className="sr-only"> ({t('common.you')})</span>}
            </span>
            {p.isHost && (
              <span className="shrink-0 rounded-sm bg-noir-800 px-1.5 py-0.5 text-xs text-paper-dim">
                {t('common.host')}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
