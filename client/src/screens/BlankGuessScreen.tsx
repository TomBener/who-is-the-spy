import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RoomState } from '@spy/shared';
import Screen, { Dots, WaitingNote } from '@/components/Screen';
import Button from '@/components/Button';
import Stamp from '@/components/Stamp';
import { socket } from '@/lib/socket';
import { stepOf, useActionLock } from '@/lib/useActionLock';

interface Props {
  roomState: RoomState;
  isHost: boolean;
  selfId: string;
}

export default function BlankGuessScreen({ roomState, isHost, selfId }: Props) {
  const { t } = useTranslation();
  const { eliminated, round } = roomState;
  const [skipping, runSkip] = useActionLock(stepOf(roomState));

  // The eliminated 白板 is the one who guesses; everyone else waits.
  const amTheBlank = eliminated?.playerId === selfId && eliminated?.role === 'blank';

  const [guess, setGuess] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const submit = () => {
    const value = guess.trim();
    if (!value || submitted) return;
    setSubmitted(true);
    socket.emit('blank:guess', { guess: value });
  };

  const waitingText = eliminated
    ? t('blankGuess.waitingName', { name: eliminated.name })
    : t('blankGuess.waiting');

  return (
    <Screen
      kicker={t('common.round', { n: round })}
      title={t('blankGuess.title')}
      subtitle={amTheBlank ? t('blankGuess.yourChance') : undefined}
      actions={
        amTheBlank ? undefined : isHost ? (
          // If the 白板 went offline or stalls, the host can move on (the
          // server treats it as a wrong guess).
          <Button
            variant="secondary"
            onClick={() => runSkip(() => socket.emit('phase:next'))}
            aria-disabled={skipping || undefined}
          >
            {t('blankGuess.skip')}
          </Button>
        ) : (
          <WaitingNote>{t('common.waitingHost')}</WaitingNote>
        )
      }
    >
      {amTheBlank ? (
        // The field and its button stay together in the page: on phones the
        // keyboard covers the bottom bar.
        <section className="panel flex flex-col gap-4 rounded-sm p-5">
          <p className="text-base font-medium text-amber">{t('blankGuess.youAreBlank')}</p>
          <input
            className="field text-center text-lg disabled:opacity-50"
            value={guess}
            onChange={(e) => setGuess(e.target.value)}
            placeholder={t('blankGuess.placeholder')}
            aria-label={t('blankGuess.placeholder')}
            disabled={submitted}
            autoFocus
            enterKeyHint="send"
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
          />
          <Button onClick={submit} disabled={submitted || !guess.trim()}>
            {submitted ? t('common.loading') : t('blankGuess.submit')}
          </Button>
        </section>
      ) : (
        <section className="panel flex flex-col items-center gap-5 rounded-sm px-5 py-8 text-center">
          <Stamp color="alert">{t('roles.blank')}</Stamp>
          <p className="flex items-center gap-2.5 text-base text-paper-dim" role="status">
            <Dots />
            {waitingText}
          </p>
        </section>
      )}
    </Screen>
  );
}
