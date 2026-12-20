import type { GameConfig, Role, SecretAssignment } from '@spy/shared';
import { MAX_PLAYERS, isPlayableSetup } from '@spy/shared';
import { pickPair } from './words.js';
import type { PlayerRecord, ServerRoom } from './room.js';

/**
 * Pure-ish game logic + phase machine. Functions here mutate the
 * authoritative {@link ServerRoom} and report *what* secret each player should
 * be told; actually emitting `secret` / `state` messages is the Durable
 * Object's job, keeping all transport I/O out of this module.
 *
 * Adapted from the Node/socket.io server: the dealt word pair now lives on
 * `room.secretPair` (set in {@link startGame}, read in {@link blankGuess} /
 * `endGame`, cleared in {@link restartGame}) instead of a module-level Map,
 * because a Durable Object is a single room and module state does not survive
 * hibernation.
 */

/** A stable error key (i18n key on the client) plus an optional message. */
export class GameError extends Error {
  constructor(
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'GameError';
  }
}

/** The owning player's id + the secret they should now be shown. */
export interface SecretEmit {
  playerId: string;
  secret: SecretAssignment | null;
}

// ----------------------------- helpers -----------------------------

function alivePlayers(room: ServerRoom): PlayerRecord[] {
  return [...room.players.values()].filter((p) => p.alive);
}

/** Fisher–Yates shuffle returning a new array (never mutates input). */
function shuffle<T>(input: readonly T[]): T[] {
  const out = input.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Clamp helper for config sanitisation. */
function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, Math.trunc(n)));
}

// --------------------------- config merge ---------------------------

/**
 * Merge a partial config from the host (lobby only) onto the room's config,
 * clamping counts to sane ranges. We deliberately do NOT reject here on
 * "too many spies" — that gate lives in {@link startGame} so the host can
 * tweak fields one at a time without intermediate states being rejected.
 */
export function applyConfig(room: ServerRoom, patch: Partial<GameConfig>): void {
  const c = room.config;
  if (patch.undercoverCount !== undefined) {
    // At least one undercover is required for a valid game (startGame enforces
    // it too); clamping here keeps the lobby from ever showing a dead config.
    c.undercoverCount = clamp(patch.undercoverCount, 1, MAX_PLAYERS);
  }
  if (patch.blankCount !== undefined) {
    c.blankCount = clamp(patch.blankCount, 0, MAX_PLAYERS);
  }
  if (patch.category !== undefined) c.category = patch.category;
  if (patch.descriptionTimer !== undefined) {
    c.descriptionTimer = clamp(patch.descriptionTimer, 0, 600);
  }
  if (patch.lang === 'zh' || patch.lang === 'en') c.lang = patch.lang;
}

// ----------------------------- dealing -----------------------------

/**
 * Validate config + player count and deal a fresh round.
 *
 * Validation (throws GameError 'invalid_config' otherwise) is
 * {@link isPlayableSetup}: at least MIN_PLAYERS, at least one undercover, and
 * civilians outnumber undercover + 白板. The lobby uses the same function.
 *
 * On success: picks ONE word pair, shuffles players, assigns roles/words,
 * moves lobby -> reveal, and returns each player's SecretAssignment to emit.
 */
export function startGame(room: ServerRoom): SecretEmit[] {
  if (room.phase !== 'lobby') {
    throw new GameError('already_started');
  }

  // Everyone in the lobby is alive; use the full roster as the deal set.
  const players = [...room.players.values()];
  const { undercoverCount, blankCount } = room.config;

  if (!isPlayableSetup(players.length, undercoverCount, blankCount)) {
    throw new GameError('invalid_config');
  }

  const pair = pickPair(room.config.category, room.config.lang);

  // Shuffle the seating, then slice out spies from the front.
  const order = shuffle(players);
  const roleFor = (i: number): Role => {
    if (i < undercoverCount) return 'undercover';
    if (i < undercoverCount + blankCount) return 'blank';
    return 'civilian';
  };

  const emits: SecretEmit[] = [];
  order.forEach((p, i) => {
    const role = roleFor(i);
    p.role = role;
    p.word =
      role === 'undercover'
        ? pair.undercover
        : role === 'blank'
          ? null
          : pair.civilian;
    p.alive = true;
    p.hasSeen = false;
    p.hasVoted = false;
    p.votesReceived = 0;
    emits.push({ playerId: p.id, secret: { word: p.word } });
  });

  // Stash the pair on the room so we can reveal it at game end.
  room.revealWords = null; // not revealed until 'ended'
  room.eliminated = null;
  room.winner = null;
  room.votes.clear();
  room.pk = null;
  room.round = 1;
  room.speakingOrder = [];
  room.currentSpeaker = 0;
  // Keep the dealt pair around (on the room, so it survives hibernation) for
  // the final reveal / the blank's guess.
  room.secretPair = { civilian: pair.civilian, undercover: pair.undercover };

  room.phase = 'reveal';
  return emits;
}

/** A player reports they've looked at their word (reveal only; idempotent). */
export function markSeen(room: ServerRoom, playerId: string): void {
  if (room.phase !== 'reveal') return;
  const p = room.players.get(playerId);
  if (p) p.hasSeen = true;
}

// --------------------------- phase machine ---------------------------

/**
 * Host-driven `phaseNext`. Advances the finite-state machine.
 */
export function advancePhase(room: ServerRoom): void {
  switch (room.phase) {
    case 'reveal':
      enterDescribe(room);
      break;

    case 'describe': {
      // Advance speaker; when we step past the last speaker, go to vote.
      if (room.currentSpeaker < room.speakingOrder.length - 1) {
        room.currentSpeaker += 1;
      } else {
        enterVote(room);
      }
      break;
    }

    case 'vote':
      // Host force-ends voting early -> tally whatever we have.
      tallyVotes(room);
      break;

    case 'voteResult': {
      const elim = room.eliminated;
      if (elim && elim.role === 'blank' && room.players.has(elim.playerId)) {
        // An eliminated 白板 (still in the room) gets their guess.
        room.phase = 'blankGuess';
      } else if (!elim && room.pk) {
        // Tied vote: the tied players describe again, then a runoff vote —
        // unless someone left meanwhile and that already decided the game.
        if (!endIfDecided(room)) enterDescribe(room);
      } else {
        resolveAfterElimination(room);
      }
      break;
    }

    case 'blankGuess':
      // Host can skip a stalling blank: treat as a wrong guess.
      resolveAfterElimination(room);
      break;

    case 'lobby':
    case 'ended':
      // No-op: nothing to advance from here (use start/restart instead).
      break;
  }
}

/**
 * reveal -> describe (or voteResult -> PK describe): build a shuffled
 * speaking order of the ALIVE players, or only the tied players in a PK.
 */
function enterDescribe(room: ServerRoom): void {
  room.speakingOrder = shuffle(room.pk ?? alivePlayers(room).map((p) => p.id));
  room.currentSpeaker = 0;
  // Clear any stale vote artefacts from the previous round.
  room.eliminated = null;
  for (const p of room.players.values()) {
    p.hasVoted = false;
    p.votesReceived = 0;
  }
  room.votes.clear();
  room.phase = 'describe';
}

/** describe -> vote: reset per-round vote tallies. */
function enterVote(room: ServerRoom): void {
  room.votes.clear();
  for (const p of room.players.values()) {
    p.hasVoted = false;
    p.votesReceived = 0;
  }
  room.phase = 'vote';
}

// ------------------------------- voting -------------------------------

/**
 * Record a vote from `voterId` against `targetId`. Both must be ALIVE, the
 * voter may not vote for themselves, and may vote only once. In a PK runoff
 * the target must be one of the tied players. Returns true once every alive
 * player has voted (so the caller can auto-advance the tally).
 */
export function castVote(
  room: ServerRoom,
  voterId: string,
  targetId: string,
): { allVoted: boolean } {
  if (room.phase !== 'vote') throw new GameError('not_your_turn');

  const voter = room.players.get(voterId);
  const target = room.players.get(targetId);
  if (!voter || !voter.alive) throw new GameError('not_your_turn');
  if (voter.hasVoted) throw new GameError('not_your_turn');
  if (!target || !target.alive) throw new GameError('invalid_config');
  if (targetId === voterId) throw new GameError('invalid_config');
  if (room.pk && !room.pk.includes(targetId)) throw new GameError('invalid_config');

  room.votes.set(voterId, targetId);
  voter.hasVoted = true;

  const alive = alivePlayers(room);
  const allVoted = alive.every((p) => p.hasVoted);
  return { allVoted };
}

/**
 * Tally the current round's votes, eliminate the top target, and move to
 * `voteResult`.
 *
 * Tie rule (standard PK): if several players share the highest vote count,
 * no one is eliminated yet; the tied players describe once more and everyone
 * votes again, choosing only among them. If the runoff ties again, or nobody
 * voted at all (host force-advanced an empty vote), NO ONE is eliminated and
 * a fresh round starts. Never random: a random elimination would be unfair.
 * All of these surface `voteResult` with `eliminated:null`; `pk` tells the UI
 * whether a runoff comes next.
 */
export function tallyVotes(room: ServerRoom): void {
  // Reset displayed counts, then accumulate from the raw ballot map.
  for (const p of room.players.values()) p.votesReceived = 0;
  for (const targetId of room.votes.values()) {
    const t = room.players.get(targetId);
    if (t) t.votesReceived += 1;
  }

  const alive = alivePlayers(room);
  let max = 0;
  for (const p of alive) max = Math.max(max, p.votesReceived);

  const topTied = alive.filter((p) => p.votesReceived === max);

  if (max === 0 || topTied.length > 1) {
    room.eliminated = null;
    // First tie of the round -> PK runoff. A tie inside the runoff, or an
    // empty vote, ends the round with no elimination.
    room.pk = !room.pk && max > 0 ? topTied.map((p) => p.id) : null;
    room.phase = 'voteResult';
    return;
  }

  const victim = topTied[0]!;
  victim.alive = false;

  room.pk = null;
  room.eliminated = {
    playerId: victim.id,
    name: victim.name,
    role: victim.role ?? 'civilian',
  };
  room.phase = 'voteResult';
}

// --------------------------- blank guess ---------------------------

/**
 * The just-eliminated 白板 submits their single guess at the civilian word.
 * Only the eliminated blank may call this, and only during `blankGuess`.
 * A correct (case-insensitive, trimmed) guess wins the game for the spies
 * instantly; otherwise we fall through to the normal win check.
 */
export function blankGuess(
  room: ServerRoom,
  guesserId: string,
  guess: string,
): void {
  if (room.phase !== 'blankGuess') throw new GameError('not_your_turn');
  const elim = room.eliminated;
  if (!elim || elim.role !== 'blank' || elim.playerId !== guesserId) {
    throw new GameError('not_your_turn');
  }

  const target = (room.secretPair?.civilian ?? '').trim().toLowerCase();
  const got = guess.trim().toLowerCase();

  if (target && got === target) {
    // Blank guessed the civilian word -> spies win outright.
    endGame(room, 'undercover');
    return;
  }
  resolveAfterElimination(room);
}

// ------------------------------ resolution ------------------------------

/**
 * After an elimination (or a wrong/skipped blank guess), run the win check
 * and either end the game or start the next round.
 *
 * Win check ({@link endIfDecided}), else the next round.
 */
function resolveAfterElimination(room: ServerRoom): void {
  if (!endIfDecided(room)) startNextRound(room);
}

/**
 * Win check — spies = alive `undercover` + alive `blank`:
 *  - spies == 0                -> civilians win
 *  - spies >= alive civilians  -> undercover (spies) win
 * Ends the game and returns true when a side has won; otherwise false.
 */
function endIfDecided(room: ServerRoom): boolean {
  const alive = alivePlayers(room);
  const spies = alive.filter(
    (p) => p.role === 'undercover' || p.role === 'blank',
  ).length;
  const civilians = alive.filter((p) => p.role === 'civilian').length;

  if (spies === 0) {
    endGame(room, 'civilians');
    return true;
  }
  if (spies >= civilians) {
    endGame(room, 'undercover');
    return true;
  }
  return false;
}

/** Begin a new round: bump round, fresh speaking order, clear vote state. */
function startNextRound(room: ServerRoom): void {
  room.round += 1;
  room.eliminated = null;
  room.pk = null;
  room.votes.clear();
  for (const p of room.players.values()) {
    p.hasVoted = false;
    p.votesReceived = 0;
  }
  room.speakingOrder = shuffle(alivePlayers(room).map((p) => p.id));
  room.currentSpeaker = 0;
  room.phase = 'describe';
}

/** Finish the game: set winner + reveal the word pair to everyone. */
function endGame(room: ServerRoom, winner: 'civilians' | 'undercover'): void {
  room.phase = 'ended';
  room.winner = winner;
  room.revealWords = room.secretPair
    ? { civilian: room.secretPair.civilian, undercover: room.secretPair.undercover }
    : null;
}

// ------------------------------ restart ------------------------------

/**
 * Reset the room back to lobby for another game with the same players. Clears
 * all secrets/roles/votes/eliminated/winner/reveal and revives everyone.
 * Returns the secret re-emits (everyone -> null) so the client can clear its
 * stale "your word" view.
 */
export function restartGame(room: ServerRoom): SecretEmit[] {
  room.phase = 'lobby';
  room.round = 0;
  room.speakingOrder = [];
  room.currentSpeaker = 0;
  room.eliminated = null;
  room.winner = null;
  room.revealWords = null;
  room.votes.clear();
  room.pk = null;
  room.secretPair = null;

  const emits: SecretEmit[] = [];
  for (const p of room.players.values()) {
    p.role = null;
    p.word = null;
    p.alive = true;
    p.hasSeen = false;
    p.hasVoted = false;
    p.votesReceived = 0;
    emits.push({ playerId: p.id, secret: null });
  }
  return emits;
}

/** The current secret for a player, used to re-send a `secret` on reconnect. */
export function secretFor(player: PlayerRecord): SecretAssignment | null {
  if (player.role === null) return null;
  return { word: player.word };
}

// ------------------------------ leaving ------------------------------

/**
 * Remove a seat for good (the player tapped Leave). Mid-game this also
 * repairs everything that pointed at them, then re-runs the win check, so a
 * departing spy can't leave the table playing a game that's already decided.
 */
export function removePlayer(room: ServerRoom, playerId: string): void {
  room.players.delete(playerId);
  if (room.phase === 'lobby' || room.phase === 'ended') return;

  // Speaking order: drop them, keeping the pointer on the same next speaker.
  const idx = room.speakingOrder.indexOf(playerId);
  if (idx !== -1) {
    room.speakingOrder = room.speakingOrder.filter((id) => id !== playerId);
    if (idx < room.currentSpeaker) room.currentSpeaker -= 1;
  }

  // Their ballot is void, and anyone who voted for them may vote again.
  room.votes.delete(playerId);
  for (const [voterId, targetId] of [...room.votes]) {
    if (targetId !== playerId) continue;
    room.votes.delete(voterId);
    const voter = room.players.get(voterId);
    if (voter) voter.hasVoted = false;
  }

  if (room.pk) {
    room.pk = room.pk.filter((id) => id !== playerId);
    if (room.pk.length < 2) room.pk = null;
  }

  switch (room.phase) {
    case 'reveal':
      endIfDecided(room);
      break;

    case 'describe':
      if (endIfDecided(room)) break;
      if (room.currentSpeaker >= room.speakingOrder.length) enterVote(room);
      break;

    case 'vote': {
      if (endIfDecided(room)) break;
      const alive = alivePlayers(room);
      if (alive.length > 0 && alive.every((p) => p.hasVoted)) tallyVotes(room);
      break;
    }

    case 'voteResult':
      // The host's "continue" runs the win check (and skips the 白板 guess
      // if the eliminated 白板 is the one who left).
      break;

    case 'blankGuess':
      if (room.eliminated?.playerId === playerId) resolveAfterElimination(room);
      break;
  }
}
