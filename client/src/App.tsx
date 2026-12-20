import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Header from '@/components/Header';
import Toast from '@/components/Toast';
import Screen, { Dots } from '@/components/Screen';
import HomeScreen from '@/screens/HomeScreen';
import LobbyScreen from '@/screens/LobbyScreen';
import RevealScreen from '@/screens/RevealScreen';
import DescribeScreen from '@/screens/DescribeScreen';
import VoteScreen from '@/screens/VoteScreen';
import VoteResultScreen from '@/screens/VoteResultScreen';
import BlankGuessScreen from '@/screens/BlankGuessScreen';
import ResultScreen from '@/screens/ResultScreen';
import { hasResumableSession, resumeSession } from '@/lib/socket';
import { screenKey } from '@/lib/screenTransition';
import { bindSocket, useStore } from '@/store';

/** Give up on a silent resume after this long and show Home. */
const RESUME_TIMEOUT_MS = 8000;

export default function App() {
  const { i18n } = useTranslation();
  const token = useStore((s) => s.token);
  const selfId = useStore((s) => s.selfId) ?? '';
  const roomState = useStore((s) => s.roomState);
  const secret = useStore((s) => s.secret);

  // Idempotent — bindSocket() also runs from main.tsx; guarded internally.
  useEffect(() => {
    bindSocket();
  }, []);

  // On a fresh page load, silently re-join the room from the last session
  // (reload / PWA relaunch) so mid-game players don't land back on Home.
  // Until the room's state arrives, show "rejoining" instead of flashing Home.
  const [resuming, setResuming] = useState(hasResumableSession);
  useEffect(() => {
    void resumeSession(token).then((ok) => {
      if (!ok) setResuming(false);
    });
    // Boot-time only: the token is stable for the life of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (roomState) setResuming(false);
  }, [roomState]);
  useEffect(() => {
    if (!resuming) return;
    const id = setTimeout(() => setResuming(false), RESUME_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [resuming]);

  // Keep <html lang> in sync with the active language.
  useEffect(() => {
    const lng = i18n.language?.startsWith('en') ? 'en' : 'zh';
    document.documentElement.lang = lng;
  }, [i18n.language]);

  // On a screen change: start at the top, and move focus to the new title so
  // screen readers announce the new step (unless a field took focus itself).
  // Runs inside the view transition's update, before the "after" snapshot.
  const key = resuming && !roomState ? 'resuming' : screenKey(roomState);
  const firstScreen = useRef(true);
  useLayoutEffect(() => {
    if (firstScreen.current) {
      firstScreen.current = false;
      return;
    }
    window.scrollTo(0, 0);
    const active = document.activeElement;
    if (!active || active === document.body || !active.isConnected) {
      document.querySelector<HTMLElement>('[data-screen-title]')?.focus({ preventScroll: true });
    }
  }, [key]);

  const me = roomState?.players.find((p) => p.id === selfId);
  const isHost = !!me?.isHost;

  const renderScreen = () => {
    if (!roomState) return resuming ? <ResumingScreen /> : <HomeScreen />;

    switch (roomState.phase) {
      case 'lobby':
        return <LobbyScreen roomState={roomState} isHost={isHost} selfId={selfId} />;
      case 'reveal':
        return (
          <RevealScreen
            roomState={roomState}
            secret={secret}
            isHost={isHost}
            selfId={selfId}
          />
        );
      case 'describe':
        return (
          <DescribeScreen
            roomState={roomState}
            secret={secret}
            isHost={isHost}
            selfId={selfId}
          />
        );
      case 'vote':
        return (
          <VoteScreen
            // A fresh screen per ballot: the runoff shares the round number
            // with the first vote, and a phone that slept through the result
            // must not carry its old local vote lock into the runoff.
            key={`${roomState.round}|${roomState.pk?.join(',') ?? ''}`}
            roomState={roomState}
            secret={secret}
            isHost={isHost}
            selfId={selfId}
          />
        );
      case 'voteResult':
        return (
          <VoteResultScreen roomState={roomState} isHost={isHost} selfId={selfId} />
        );
      case 'blankGuess':
        return (
          <BlankGuessScreen
            key={roomState.round}
            roomState={roomState}
            isHost={isHost}
            selfId={selfId}
          />
        );
      case 'ended':
        return <ResultScreen roomState={roomState} isHost={isHost} selfId={selfId} />;
      default:
        return <HomeScreen />;
    }
  };

  return (
    <>
      <Header />
      {renderScreen()}
      <footer className="safe-x safe-bottom pt-3 text-center">
        <p className="text-xs text-paper-faint">Built by Opus 5.5 · Tuned by Fable 5.2</p>
      </footer>
      <Toast />
    </>
  );
}

function ResumingScreen() {
  const { t } = useTranslation();
  return (
    <Screen center>
      <p role="status" className="flex items-center justify-center gap-3 text-base text-paper-dim">
        <Dots />
        {t('common.resuming')}
      </p>
    </Screen>
  );
}
