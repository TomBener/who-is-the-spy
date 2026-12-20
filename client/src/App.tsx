import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import Header from '@/components/Header';
import Toast from '@/components/Toast';
import HomeScreen from '@/screens/HomeScreen';
import LobbyScreen from '@/screens/LobbyScreen';
import RevealScreen from '@/screens/RevealScreen';
import DescribeScreen from '@/screens/DescribeScreen';
import VoteScreen from '@/screens/VoteScreen';
import VoteResultScreen from '@/screens/VoteResultScreen';
import BlankGuessScreen from '@/screens/BlankGuessScreen';
import ResultScreen from '@/screens/ResultScreen';
import { resumeSession } from '@/lib/socket';
import { bindSocket, useStore } from '@/store';

export default function App() {
  const { i18n } = useTranslation();
  const connected = useStore((s) => s.connected);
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
  useEffect(() => {
    void resumeSession(token);
    // Boot-time only: the token is stable for the life of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep <html lang> in sync with the active language.
  useEffect(() => {
    const lng = i18n.language?.startsWith('en') ? 'en' : 'zh';
    document.documentElement.lang = lng;
  }, [i18n.language]);

  const me = roomState?.players.find((p) => p.id === selfId);
  const isHost = !!me?.isHost;

  const renderScreen = () => {
    if (!roomState) return <HomeScreen />;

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
      {/* Subtle reconnecting banner — only meaningful once we're in a room
          (on Home there is no socket to reconnect). */}
      {!connected && roomState && (
        <div className="safe-x z-10">
          <div className="mx-auto -mt-1 mb-1 w-full max-w-md">
            <ReconnectBanner />
          </div>
        </div>
      )}
      {renderScreen()}
      <footer className="safe-x safe-bottom pt-1 text-center">
        <span className="label normal-case tracking-[0.14em] text-paper-dim">
          Built by Opus 4.8 · Tuned by Fable 5
        </span>
      </footer>
      <Toast />
    </>
  );
}

function ReconnectBanner() {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-center gap-2 rounded-full bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 ring-1 ring-amber-400/30">
      <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
      {t('common.offline')}
    </div>
  );
}
