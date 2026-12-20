import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Lang } from '@spy/shared';
import { ROOM_CODE_LENGTH } from '@spy/shared';
import Screen from '@/components/Screen';
import Button from '@/components/Button';
import { Mark } from '@/components/Header';
import { createRoom, joinRoom } from '@/lib/socket';
import { useStore } from '@/store';

const NAME_KEY = 'spy:lastName';
/** If the room never shows up after a successful request, let the user retry. */
const BUSY_TIMEOUT_MS = 8000;

function codeFromUrl(): string {
  const raw = new URLSearchParams(window.location.search).get('code') ?? '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH);
}

export default function HomeScreen() {
  const { t, i18n } = useTranslation();
  const token = useStore((s) => s.token);
  const setError = useStore((s) => s.setError);

  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) ?? '';
    } catch {
      return '';
    }
  });
  // Opened from an invite link / QR (?code=XXXX): joining is the main action.
  const [code, setCode] = useState(codeFromUrl);
  const [invited] = useState(() => codeFromUrl().length > 0);
  const [busy, setBusy] = useState<null | 'create' | 'join'>(null);

  // On success the room screen replaces this one when the first state
  // arrives; until then the button keeps saying "loading".
  const busyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (busyTimer.current) clearTimeout(busyTimer.current);
    },
    [],
  );
  const holdBusy = () => {
    if (busyTimer.current) clearTimeout(busyTimer.current);
    busyTimer.current = setTimeout(() => setBusy(null), BUSY_TIMEOUT_MS);
  };

  const rememberName = (value: string) => {
    try {
      localStorage.setItem(NAME_KEY, value.trim());
    } catch {
      /* ignore */
    }
  };

  const lang: Lang = i18n.language?.startsWith('en') ? 'en' : 'zh';

  const handleCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('nameRequired');
      return;
    }
    setBusy('create');
    rememberName(trimmed);
    const res = await createRoom({ token, name: trimmed, lang });
    if (res.ok) {
      holdBusy();
    } else {
      setBusy(null);
      if (res.error) setError(res.error);
    }
  };

  const handleJoin = async () => {
    const trimmedName = name.trim();
    const trimmedCode = code.trim().toUpperCase();
    if (!trimmedName) {
      setError('nameRequired');
      return;
    }
    if (trimmedCode.length < ROOM_CODE_LENGTH) {
      setError('codeRequired');
      return;
    }
    setBusy('join');
    rememberName(trimmedName);
    const res = await joinRoom({ token, code: trimmedCode, name: trimmedName });
    if (res.ok) {
      holdBusy();
    } else {
      setBusy(null);
      if (res.error) setError(res.error);
    }
  };

  const createButton = (
    <Button
      variant={invited ? 'secondary' : 'primary'}
      onClick={handleCreate}
      disabled={busy !== null}
    >
      {busy === 'create' ? t('common.loading') : t('home.createButton')}
    </Button>
  );

  const joinRow = (
    <div className="flex gap-2">
      <input
        className="field min-w-0 flex-1 text-center font-mono text-xl font-bold uppercase tracking-[0.3em] text-amber placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:normal-case placeholder:tracking-normal"
        value={code}
        onChange={(e) =>
          setCode(
            e.target.value
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, '')
              .slice(0, ROOM_CODE_LENGTH),
          )
        }
        placeholder={t('home.codePlaceholder')}
        aria-label={t('common.roomCode')}
        inputMode="text"
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        maxLength={ROOM_CODE_LENGTH}
        enterKeyHint="go"
        onKeyDown={(e) => {
          if (e.key === 'Enter') void handleJoin();
        }}
      />
      <Button
        variant={invited ? 'primary' : 'secondary'}
        fullWidth={false}
        className="shrink-0 px-6"
        onClick={handleJoin}
        disabled={busy !== null}
      >
        {busy === 'join' ? t('common.loading') : t('home.joinButton')}
      </Button>
    </div>
  );

  const divider = (
    <div className="flex items-center gap-3 text-sm text-paper-faint">
      <span className="h-px flex-1 bg-noir-700" />
      {t('home.orDivider')}
      <span className="h-px flex-1 bg-noir-700" />
    </div>
  );

  return (
    <Screen center>
      <div className="flex flex-col items-center text-center">
        <span className="text-amber motion-safe:animate-flicker">
          <Mark className="h-12 w-12" />
        </span>
        <h1
          data-screen-title
          tabIndex={-1}
          className="mt-3 text-[2rem] font-extrabold leading-tight tracking-[0.04em] text-paper"
        >
          {t('app.title')}
        </h1>
        <p className="mt-1.5 text-base text-paper-dim">{t('app.tagline')}</p>
      </div>

      <div className="panel flex flex-col gap-5 rounded-sm p-5">
        <div>
          <label htmlFor="nickname" className="mb-2 block text-sm font-medium text-paper-dim">
            {t('home.namePlaceholder')}
          </label>
          <input
            id="nickname"
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('home.nameExample')}
            maxLength={16}
            autoComplete="nickname"
            enterKeyHint="done"
          />
        </div>

        {invited ? (
          <>
            {joinRow}
            {divider}
            {createButton}
          </>
        ) : (
          <>
            {createButton}
            {divider}
            {joinRow}
          </>
        )}
      </div>

      <p className="px-2 text-center text-sm text-paper-faint">{t('home.hint')}</p>
    </Screen>
  );
}
