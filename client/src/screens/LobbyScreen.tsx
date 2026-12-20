import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { GameConfig, RoomState } from '@spy/shared';
import {
  CATEGORIES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  isPlayableSetup,
  maxSpecialRoles,
} from '@spy/shared';
import Screen, { SectionTitle, WaitingNote } from '@/components/Screen';
import Button from '@/components/Button';
import QRCode from '@/components/QRCode';
import PlayerList from '@/components/PlayerList';
import NumberStepper from '@/components/NumberStepper';
import { socket } from '@/lib/socket';
import { stepOf, useActionLock } from '@/lib/useActionLock';

interface Props {
  roomState: RoomState;
  isHost: boolean;
  selfId: string;
}

const TIMER_OPTIONS = [0, 30, 60, 90];

function Chevron() {
  return (
    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-paper-dim">
      <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <path d="M4 6l4 4 4-4" />
      </svg>
    </span>
  );
}

export default function LobbyScreen({ roomState, isHost, selfId }: Props) {
  const { t, i18n } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );
  const [starting, runStart] = useActionLock(stepOf(roomState));

  const lang: 'zh' | 'en' = i18n.language?.startsWith('en') ? 'en' : 'zh';
  const joinUrl = `${window.location.origin}/?code=${roomState.code}`;
  const playerCount = roomState.players.length;
  const config = roomState.config;

  // Same rule as the server (isPlayableSetup): civilians must outnumber
  // undercover + 白板, so the steppers stop at maxSpecialRoles.
  const specialMax = maxSpecialRoles(playerCount);
  const specialUsed = config.undercoverCount + config.blankCount;

  const canStart = isPlayableSetup(playerCount, config.undercoverCount, config.blankCount);
  const remaining = Math.max(0, MIN_PLAYERS - playerCount);
  const startHint =
    playerCount < MIN_PLAYERS
      ? t('lobby.needMore', { min: MIN_PLAYERS, remaining })
      : specialUsed > specialMax
        ? t('lobby.tooManySpecial')
        : null;

  const patchConfig = (patch: Partial<GameConfig>) => {
    socket.emit('game:config', { config: patch });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked — the code is shown on screen anyway */
    }
  };

  const categoryLabel =
    CATEGORIES.find((c) => c.key === config.category)?.label[lang] ?? config.category;
  const timerLabel =
    config.descriptionTimer === 0
      ? t('lobby.timerOff')
      : t('lobby.timerSeconds', { count: config.descriptionTimer });

  return (
    <Screen
      title={t('lobby.title')}
      subtitle={isHost ? t('lobby.hostHint') : t('lobby.waitingHostHint')}
      actions={
        isHost ? (
          <>
            {startHint && (
              <p className="text-center text-sm text-amber" role="status">
                {startHint}
              </p>
            )}
            <Button
              onClick={() => runStart(() => socket.emit('game:start'))}
              disabled={!canStart}
              aria-disabled={starting || undefined}
            >
              {t('lobby.start')}
            </Button>
          </>
        ) : (
          <WaitingNote>{t('lobby.waitingHost')}</WaitingNote>
        )
      }
    >
      {/* Invite: the code people type, the QR they scan, the link to send. */}
      <section className="panel flex items-center gap-4 rounded-sm p-4">
        <div className="flex min-w-0 flex-1 flex-col items-start">
          <span className="text-sm text-paper-dim">{t('common.roomCode')}</span>
          <span className="code mt-1 text-[2.5rem] font-extrabold leading-none">
            {roomState.code}
          </span>
          <p className="mt-2 text-sm text-paper-dim">{t('lobby.inviteHint')}</p>
          <Button
            variant="secondary"
            size="md"
            fullWidth={false}
            className="mt-3"
            onClick={handleCopy}
          >
            {copied ? (
              <>
                <svg viewBox="0 0 16 16" className="h-4 w-4 text-amber" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
                  <path d="M3 8.5l3.2 3.2L13 4.5" />
                </svg>
                {t('common.copied')}
              </>
            ) : (
              t('lobby.copyLink')
            )}
          </Button>
        </div>
        <QRCode value={joinUrl} size={116} />
      </section>

      <section>
        <SectionTitle aside={`${playerCount} / ${MAX_PLAYERS}`}>{t('lobby.players')}</SectionTitle>
        <PlayerList players={roomState.players} selfId={selfId} />
      </section>

      <section>
        <SectionTitle>{t('lobby.configTitle')}</SectionTitle>
        {isHost ? (
          <div className="panel grid grid-cols-2 gap-x-4 gap-y-5 rounded-sm p-4">
            <NumberStepper
              label={t('lobby.undercover')}
              value={config.undercoverCount}
              min={1}
              max={Math.max(1, specialMax - config.blankCount)}
              onChange={(v) => patchConfig({ undercoverCount: v })}
            />
            <NumberStepper
              label={t('lobby.blank')}
              value={config.blankCount}
              min={0}
              max={Math.max(0, specialMax - config.undercoverCount)}
              onChange={(v) => patchConfig({ blankCount: v })}
            />
            <label className="flex min-w-0 flex-col gap-2">
              <span className="text-sm text-paper-dim">{t('lobby.category')}</span>
              <span className="relative">
                <select
                  className="field cursor-pointer appearance-none py-2.5 pl-3 pr-9"
                  value={config.category}
                  onChange={(e) => patchConfig({ category: e.target.value })}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label[lang]}
                    </option>
                  ))}
                </select>
                <Chevron />
              </span>
            </label>
            <label className="flex min-w-0 flex-col gap-2">
              <span className="text-sm text-paper-dim">{t('lobby.timer')}</span>
              <span className="relative">
                <select
                  className="field cursor-pointer appearance-none py-2.5 pl-3 pr-9"
                  value={config.descriptionTimer}
                  onChange={(e) => patchConfig({ descriptionTimer: Number(e.target.value) })}
                >
                  {TIMER_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s === 0 ? t('lobby.timerOff') : t('lobby.timerSeconds', { count: s })}
                    </option>
                  ))}
                </select>
                <Chevron />
              </span>
            </label>
          </div>
        ) : (
          // Everyone else sees what the host picked.
          <dl className="panel grid grid-cols-2 gap-x-4 gap-y-4 rounded-sm p-4">
            {(
              [
                [t('lobby.undercover'), config.undercoverCount],
                [t('lobby.blank'), config.blankCount],
                [t('lobby.category'), categoryLabel],
                [t('lobby.timer'), timerLabel],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex flex-col gap-1">
                <dt className="text-sm text-paper-dim">{label}</dt>
                <dd className="text-lg font-semibold text-paper">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </Screen>
  );
}
