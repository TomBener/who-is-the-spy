import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import type { RoomState, SecretAssignment } from '@spy/shared';
import Screen, { Dots, WaitingNote } from '@/components/Screen';
import Button from '@/components/Button';
import Stamp from '@/components/Stamp';
import { socket } from '@/lib/socket';
import { joinNames } from '@/lib/names';
import { stepOf, useActionLock } from '@/lib/useActionLock';

interface Props {
  roomState: RoomState;
  secret: SecretAssignment | null;
  isHost: boolean;
  selfId: string;
}

export default function RevealScreen({ roomState, secret, isHost, selfId }: Props) {
  const { t, i18n } = useTranslation();
  const [revealed, setRevealed] = useState(false);
  const [advancing, runAdvance] = useActionLock(stepOf(roomState));

  // 白板 / Mr.White has no word — shown only AFTER declassifying (no pre-tell).
  const isBlank = secret !== null && secret.word === null;

  const players = roomState.players;
  const seenCount = players.filter((p) => p.hasSeen).length;
  const notSeen = players.filter((p) => !p.hasSeen);
  const iHaveSeen = !!players.find((p) => p.id === selfId)?.hasSeen;

  const toggle = () => {
    // Tell the table once, the first time this player opens the card.
    if (!revealed && !iHaveSeen && secret) socket.emit('reveal:seen');
    setRevealed((v) => !v);
  };

  return (
    <Screen
      title={t('reveal.title')}
      subtitle={t('reveal.holdHint')}
      actions={
        isHost ? (
          <Button
            variant={notSeen.length > 0 ? 'secondary' : 'primary'}
            onClick={() => runAdvance(() => socket.emit('phase:next'))}
            aria-disabled={advancing || undefined}
          >
            {notSeen.length > 0 ? t('reveal.hostStartAnyway') : t('reveal.hostStart')}
          </Button>
        ) : (
          <WaitingNote>{t('common.waitingHost')}</WaitingNote>
        )
      }
    >
      {/* Dossier ID card. Tap to declassify — the redacted bar wipes away.
          Civilian vs undercover are intentionally identical. */}
      <div>
        <button
          type="button"
          onClick={toggle}
          aria-pressed={revealed}
          className="no-select panel block w-full overflow-hidden rounded-sm text-left transition-transform duration-150 active:translate-y-px"
        >
          <span className="flex items-center justify-between border-b border-noir-700 px-4 py-2.5">
            <span className="label">{t('reveal.fileLabel')}</span>
            <span className={clsx('label', isBlank && revealed ? 'text-alert' : 'text-amber')}>
              {isBlank && revealed ? t('reveal.noRecord') : t('reveal.classified')}
            </span>
          </span>

          <span className="relative grid min-h-[260px] place-items-center px-6 py-10 text-center">
            {/* Underneath: the word, or the 白板 notice (hidden from screen
                readers too until the cover lifts). */}
            {!secret ? (
              <Dots />
            ) : isBlank ? (
              <span className="block" aria-hidden={!revealed}>
                {/* Remounts on reveal, so the stamp lands as the cover lifts. */}
                <Stamp key={revealed ? 'shown' : 'hidden'} color="alert" animate={revealed}>
                  {t('reveal.blankTitle')}
                </Stamp>
                <span className="mx-auto mt-5 block max-w-[17rem] text-base text-paper-dim">
                  {t('reveal.blankBody')}
                </span>
              </span>
            ) : (
              <span className="block" aria-hidden={!revealed}>
                <span className="block text-sm text-paper-dim">{t('reveal.yourWord')}</span>
                <span className="mt-3 block break-all text-[2.75rem] font-extrabold leading-tight text-amber">
                  {secret.word}
                </span>
              </span>
            )}

            {/* The cover: wipes off to the left when declassified. */}
            <span
              className="redaction theme-dark absolute inset-0 grid place-items-center bg-black"
              data-open={revealed}
              aria-hidden={revealed}
            >
              <span className="flex flex-col items-center gap-3 text-paper-dim">
                <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
                  <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z" />
                  <circle cx="12" cy="12" r="2.6" />
                </svg>
                <span className="text-base">{t('reveal.tapToReveal')}</span>
              </span>
            </span>
          </span>
        </button>
        {/* Reserved line, so the hint appearing doesn't push the page down. */}
        <p className="mt-2 min-h-[1.5rem] text-center text-sm text-paper-faint">
          {revealed ? t('reveal.tapToHide') : ''}
        </p>
      </div>

      {/* Who's still reading — so nobody has to ask out loud. */}
      <div>
        <p className="text-sm tabular-nums text-paper-dim">
          {t('reveal.seenProgress', { seen: seenCount, total: players.length })}
        </p>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-noir-800">
          <div
            className="progress-fill h-full bg-amber"
            style={{ transform: `scaleX(${players.length ? seenCount / players.length : 0})` }}
          />
        </div>
        {notSeen.length > 0 && (
          <p className="mt-2 text-balance break-keep text-sm text-paper-faint">
            {t('reveal.notSeenYet', {
              names: joinNames(
                notSeen.map((p) => p.name),
                i18n.language,
              ),
            })}
          </p>
        )}
      </div>
    </Screen>
  );
}
