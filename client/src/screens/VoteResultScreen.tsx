import { useTranslation } from 'react-i18next';
import type { RoomState, Role } from '@spy/shared';
import Screen from '@/components/Screen';
import Card from '@/components/Card';
import Button from '@/components/Button';
import Stamp from '@/components/Stamp';
import PlayerList from '@/components/PlayerList';
import { socket } from '@/lib/socket';
import { joinNames } from '@/lib/names';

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
  const { eliminated, players, pk } = roomState;
  const pkNames = pk
    ? joinNames(
        pk.map((id) => players.find((p) => p.id === id)?.name ?? '?'),
        i18n.language,
      )
    : '';

  return (
    <Screen center>
      <div className="text-center">
        <span className="label">// {t('voteResult.title')}</span>
      </div>

      {eliminated ? (
        <Card className="flex flex-col items-center gap-4 text-center">
          <Stamp color={roleTone[eliminated.role]} className="animate-stamp-in">
            {t(`roles.${eliminated.role}`)}
          </Stamp>
          {/* Role only: the word stays secret until the game ends, or the
              spies and 白板 would learn the civilian word from it. */}
          <p className="text-xl font-extrabold text-paper">
            {t('voteResult.eliminated', { name: eliminated.name })}
          </p>
        </Card>
      ) : pk ? (
        // Tied top vote: the tied players go to a PK runoff.
        <Card className="flex flex-col items-center gap-3 text-center">
          <Stamp color="amber" className="animate-stamp-in">
            {t('voteResult.pk')}
          </Stamp>
          <p className="text-sm text-paper-dim">
            {t('voteResult.pkBody', { names: pkNames })}
          </p>
        </Card>
      ) : (
        // No elimination this round: nobody voted, or the runoff tied again.
        <Card className="flex flex-col items-center gap-3 text-center">
          <Stamp color="paper" className="animate-stamp-in">
            {t('voteResult.tie')}
          </Stamp>
          <p className="text-sm text-paper-dim">{t('voteResult.tieBody')}</p>
        </Card>
      )}

      {/* Vote tally */}
      <Card>
        <h3 className="label mb-3 text-paper">{t('voteResult.title')}</h3>
        <PlayerList players={players} selfId={selfId} showVotesReceived />
      </Card>

      {isHost ? (
        <Button onClick={() => socket.emit('phase:next')}>
          {t('voteResult.continue')}
        </Button>
      ) : (
        <p className="label text-center normal-case text-paper-faint">{t('common.waitingHost')}</p>
      )}
    </Screen>
  );
}
