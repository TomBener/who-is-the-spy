import { DurableObject } from 'cloudflare:workers';
import type {
  ClientMsg,
  SecretAssignment,
  ServerMsg,
} from '@spy/shared';
import { API_CREATE, DEFAULT_CONFIG, MAX_PLAYERS } from '@spy/shared';
import type { Env } from './index.js';
import type { PlayerRecord, SerializedRoom, ServerRoom } from './room.js';
import {
  createRoom,
  deserializeRoom,
  findByToken,
  isLegacyRoom,
  newPlayer,
  reassignHost,
  serializeRoom,
  toRoomState,
} from './room.js';
import {
  GameError,
  advancePhase,
  applyConfig,
  blankGuess,
  castVote,
  markSeen,
  removePlayer,
  restartGame,
  secretFor,
  startGame,
} from './game.js';

/** The seat a socket is bound to, stashed via {@link WebSocket.serializeAttachment}. */
interface SocketAttachment {
  /** Public seat id (the token is checked once, in `hello`, and not kept). */
  playerId: string;
}

/**
 * Grace period after a disconnect before we act on it (purge lobby seats,
 * hand off the host crown). A page refresh drops the socket for only a second
 * or two; without this grace, refreshing in the lobby would delete your seat
 * (and destroy the room entirely if you were alone in it).
 */
const DISCONNECT_GRACE_MS = 30_000;

/**
 * A room nobody has been connected to for this long is deleted. Without it a
 * game abandoned mid-round would live forever, and the app's auto-resume
 * would keep dropping its players back into it.
 */
const ROOM_IDLE_TTL_MS = 3 * 60 * 60 * 1000;

/**
 * One Durable Object instance == one room. Holds the authoritative
 * {@link ServerRoom} plus every player's WebSocket via the Hibernation API.
 *
 * Hibernation: when all sockets are idle the runtime may evict this object
 * from memory while keeping the (hibernatable) WebSockets open. We therefore
 * treat `this.room` as a pure cache: every mutation is written back to DO
 * storage (`serializeRoom`), and {@link getRoom} lazily rehydrates from
 * storage after a wake. Socket->seat bindings survive hibernation because they
 * live in each socket's serialized attachment, not in memory.
 */
export class RoomDO extends DurableObject<Env> {
  /** In-memory cache of the room; rebuilt from storage on demand. */
  private room: ServerRoom | null = null;

  /** Lazily load (and cache) the room from storage. */
  private async getRoom(): Promise<ServerRoom | null> {
    if (this.room) return this.room;
    const stored = await this.ctx.storage.get<SerializedRoom>('room');
    if (!stored) return null;
    if (isLegacyRoom(stored)) {
      // Saved before seat tokens existed: its seat ids are public, so anyone
      // could claim any seat. Drop it; the players just open a new room.
      await this.ctx.storage.deleteAll();
      return null;
    }
    this.room = deserializeRoom(stored);
    return this.room;
  }

  /** Persist the current room snapshot to DO storage. */
  private async persist(room: ServerRoom): Promise<void> {
    this.room = room;
    await this.ctx.storage.put('room', serializeRoom(room));
  }

  // ------------------------------ HTTP ------------------------------

  override async fetch(request: Request): Promise<Response> {
    const code = request.headers.get('x-room-code') ?? '';
    const url = new URL(request.url);

    // WebSocket upgrade — all live game traffic flows here.
    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      // Hibernation API: the runtime owns the socket; we get woken via the
      // webSocket* handlers below. The owning playerId is learned from the
      // first `hello` message and stored on the socket's attachment.
      this.ctx.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }

    // create vs join is distinguished by path; the Worker only forwards POSTs.
    if (request.method === 'POST') {
      if (url.pathname === API_CREATE) {
        return this.handleCreate(request, code);
      }
      return this.handleJoin(request, code);
    }

    return new Response('not found', { status: 404 });
  }

  /**
   * Create the room with the caller as host. If a room already exists in
   * storage, respond 409 so the Worker retries with a fresh code.
   */
  private async handleCreate(request: Request, code: string): Promise<Response> {
    const existing = await this.getRoom();
    if (existing) {
      return json({ ok: false, error: 'already_started' }, 409);
    }

    const body = (await request.json().catch(() => ({}))) as {
      token?: unknown;
      name?: unknown;
      lang?: string;
    };
    const token = str(body.token);
    const name = str(body.name);
    if (!token || !name) {
      return json({ ok: false, error: 'invalid_config' }, 400);
    }

    const config = { ...DEFAULT_CONFIG };
    // The lang chosen at create time seeds the word-bank language.
    if (body.lang === 'zh' || body.lang === 'en') config.lang = body.lang;

    const room = createRoom(code, { id: newSeatId(), token, name }, config);
    await this.persist(room);
    return json({ ok: true, code });
  }

  /**
   * Join an existing room (or resume a held seat). Validation mirrors the
   * original socket.io handler.
   */
  private async handleJoin(request: Request, code: string): Promise<Response> {
    const room = await this.getRoom();
    if (!room) {
      return json({ ok: false, error: 'room_not_found' }, 404);
    }

    const body = (await request.json().catch(() => ({}))) as {
      token?: unknown;
      name?: unknown;
    };
    const token = str(body.token);
    const name = str(body.name);
    if (!token || !name) {
      return json({ ok: false, error: 'invalid_config' }, 400);
    }

    const nameTakenBy = (exceptId?: string) =>
      [...room.players.values()].some(
        (p) => p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase(),
      );

    const existing = findByToken(room, token);
    if (existing) {
      // Reconnection: resume the same seat. (The socket re-binds on `hello`.)
      if (nameTakenBy(existing.id)) {
        return json({ ok: false, error: 'name_taken' }, 409);
      }
      existing.name = name;
      await this.persist(room);
      return json({ ok: true, code });
    }

    // New player joining.
    if (room.phase !== 'lobby') {
      return json({ ok: false, error: 'already_started' }, 409);
    }
    if (room.players.size >= MAX_PLAYERS) {
      return json({ ok: false, error: 'room_full' }, 409);
    }
    if (nameTakenBy()) {
      return json({ ok: false, error: 'name_taken' }, 409);
    }

    const id = newSeatId();
    room.players.set(id, newPlayer(id, token, name, false));
    await this.persist(room);
    return json({ ok: true, code });
  }

  // --------------------------- WebSocket ---------------------------

  override async webSocketMessage(
    ws: WebSocket,
    raw: string | ArrayBuffer,
  ): Promise<void> {
    let msg: ClientMsg;
    try {
      msg = JSON.parse(typeof raw === 'string' ? raw : '') as ClientMsg;
    } catch {
      send(ws, { t: 'error', code: 'internal_error' });
      return;
    }

    try {
      if (msg.t === 'hello') {
        await this.onHello(ws, str(msg.token));
        return;
      }

      // All other actions require an already-bound seat.
      const attachment = ws.deserializeAttachment() as SocketAttachment | null;
      const playerId = attachment?.playerId;
      const room = await this.getRoom();
      if (!playerId || !room || !room.players.get(playerId)) {
        send(ws, { t: 'error', code: 'room_not_found' });
        return;
      }

      await this.onAction(ws, room, playerId, msg);
    } catch (err) {
      if (err instanceof GameError) {
        send(ws, { t: 'error', code: err.code, message: err.message });
      } else {
        send(ws, { t: 'error', code: 'internal_error' });
      }
    }
  }

  /** Bind a (re)connecting socket to the seat its token owns and prime its view. */
  private async onHello(ws: WebSocket, token: string): Promise<void> {
    const room = await this.getRoom();
    const seat = room ? findByToken(room, token) : undefined;
    if (!room || !seat) {
      send(ws, { t: 'error', code: 'room_not_found' });
      ws.close(1000, 'room_not_found');
      return;
    }

    ws.serializeAttachment({ playerId: seat.id } satisfies SocketAttachment);
    seat.connected = true;
    seat.lastSeen = Date.now();
    room.idleSince = null;

    send(ws, { t: 'id', playerId: seat.id });
    send(ws, { t: 'state', state: toRoomState(room) });
    // If a round is in progress, hand this socket its private secret.
    if (room.phase !== 'lobby') {
      send(ws, { t: 'secret', secret: secretFor(seat) });
    }

    await this.persist(room);
    // Let everyone see them (re)connect.
    this.broadcast(room);
  }

  /** Dispatch a non-hello client intent against the authoritative room. */
  private async onAction(
    ws: WebSocket,
    room: ServerRoom,
    playerId: string,
    msg: Exclude<ClientMsg, { t: 'hello' }>,
  ): Promise<void> {
    const isHost = room.hostId === playerId;
    const requireHost = (): void => {
      if (!isHost) throw new GameError('not_host');
    };

    switch (msg.t) {
      case 'config': {
        requireHost();
        if (room.phase !== 'lobby') throw new GameError('already_started');
        applyConfig(room, msg.config ?? {});
        break;
      }

      case 'start': {
        requireHost();
        // Don't deal a word to someone who is gone (e.g. dropped mid-game,
        // then the host restarted and started again within the grace period).
        if (room.phase === 'lobby') {
          for (const p of this.goneSeats(room)) removePlayer(room, p.id);
        }
        const emits = startGame(room);
        await this.persist(room);
        for (const e of emits) this.sendSecret(e.playerId, e.secret);
        this.broadcast(room);
        return;
      }

      case 'phaseNext': {
        requireHost();
        advancePhase(room);
        break;
      }

      case 'seen': {
        markSeen(room, playerId);
        break;
      }

      case 'vote': {
        const { allVoted } = castVote(room, playerId, msg.targetId);
        // Auto-tally once everyone alive has voted.
        if (allVoted) advancePhase(room);
        break;
      }

      case 'blankGuess': {
        blankGuess(room, playerId, msg.guess ?? '');
        break;
      }

      case 'restart': {
        requireHost();
        const emits = restartGame(room);
        await this.persist(room);
        for (const e of emits) this.sendSecret(e.playerId, e.secret);
        // Seats that dropped mid-game were never purged (the alarm only
        // purges in the lobby); clear the ones that are gone for good now.
        // Ones that dropped only moments ago are left to their pending alarm.
        for (const p of this.goneSeats(room)) removePlayer(room, p.id);
        await this.persist(room);
        this.broadcast(room);
        return;
      }

      case 'leave': {
        await this.removeSeat(room, playerId);
        ws.close(1000, 'left');
        return;
      }
    }

    await this.persist(room);
    this.broadcast(room);
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.onDisconnect(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.onDisconnect(ws);
  }

  /**
   * A socket dropped. The seat is kept (marked offline) in every phase so a
   * page refresh / brief network blip can resume it; the alarm below handles
   * players who never come back (lobby seat purge + host handoff) after
   * {@link DISCONNECT_GRACE_MS}.
   *
   * A seat stays online if it still has another open socket: after a network
   * switch the old socket's close often arrives AFTER the new socket's
   * `hello`, and a second tab shares the seat too.
   */
  private async onDisconnect(ws: WebSocket): Promise<void> {
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    const playerId = attachment?.playerId;
    if (!playerId) return;
    const room = await this.getRoom();
    if (!room) return;
    const seat = room.players.get(playerId);
    if (!seat) return;

    seat.connected = this.liveSeatIds(ws).has(playerId);
    if (!seat.connected) seat.lastSeen = Date.now();
    await this.persist(room);
    this.broadcast(room);
    if (!seat.connected) {
      await this.ctx.storage.setAlarm(Date.now() + DISCONNECT_GRACE_MS);
    }
  }

  /**
   * Deferred disconnect cleanup, run {@link DISCONNECT_GRACE_MS} after a
   * disconnect (and re-armed as needed). For seats gone longer than the
   * grace period: marks them offline, purges them in the lobby (destroying an
   * emptied room), and hands the host crown on if the host is one of them.
   * Also deletes a room nobody has been connected to for
   * {@link ROOM_IDLE_TTL_MS}.
   */
  override async alarm(): Promise<void> {
    const room = await this.getRoom();
    if (!room) return;
    const now = Date.now();
    const live = this.liveSeatIds();
    let changed = false;
    let next: number | null = null;
    const wakeAt = (t: number) => {
      next = next === null ? t : Math.min(next, t);
    };

    // Trust the sockets, not the flags: a close/hello race may have left a
    // flag stale in either direction. A seat without a socket that was seen
    // within the grace period (just joined, or just dropped) is undecided.
    for (const p of room.players.values()) {
      let connected = p.connected;
      if (live.has(p.id)) connected = true;
      else if (this.isGone(p, live, now)) connected = false;
      else wakeAt(p.lastSeen + DISCONNECT_GRACE_MS);
      if (p.connected !== connected) {
        p.connected = connected;
        changed = true;
      }
    }

    if (room.phase === 'lobby') {
      for (const p of this.goneSeats(room, live, now)) {
        room.players.delete(p.id);
        changed = true;
      }
      if (room.players.size === 0) {
        this.room = null;
        await this.ctx.storage.deleteAll();
        return;
      }
    }

    const host = room.players.get(room.hostId);
    if (!host || this.isGone(host, live, now)) {
      reassignHost(room);
      changed = true;
    }

    if (live.size === 0) {
      if (room.idleSince === null) {
        room.idleSince = now;
        changed = true;
      }
      if (now - room.idleSince >= ROOM_IDLE_TTL_MS) {
        this.room = null;
        await this.ctx.storage.deleteAll();
        return;
      }
      wakeAt(room.idleSince + ROOM_IDLE_TTL_MS);
    } else if (room.idleSince !== null) {
      room.idleSince = null;
      changed = true;
    }

    if (changed) {
      await this.persist(room);
      this.broadcast(room);
    }
    if (next !== null) await this.ctx.storage.setAlarm(next);
  }

  /** No open socket, and not seen for the whole grace period. */
  private isGone(p: PlayerRecord, live: Set<string>, now: number): boolean {
    return !live.has(p.id) && now - p.lastSeen >= DISCONNECT_GRACE_MS;
  }

  /** Seats that are gone for good (see {@link isGone}). */
  private goneSeats(
    room: ServerRoom,
    live = this.liveSeatIds(),
    now = Date.now(),
  ): PlayerRecord[] {
    return [...room.players.values()].filter((p) => this.isGone(p, live, now));
  }

  /**
   * Remove a seat (repairing any game in progress, see {@link removePlayer}).
   * If the room is now empty, wipe storage entirely. Otherwise reassign host
   * if the leaver held it, persist and broadcast. Returns true if the room
   * was destroyed.
   */
  private async removeSeat(room: ServerRoom, playerId: string): Promise<boolean> {
    const wasHost = room.hostId === playerId;
    removePlayer(room, playerId);

    if (room.players.size === 0) {
      this.room = null;
      await this.ctx.storage.deleteAll();
      return true;
    }

    if (wasHost) reassignHost(room);
    await this.persist(room);
    this.broadcast(room);
    return false;
  }

  // ---------------------------- transport ----------------------------

  /** Broadcast the public snapshot to every socket bound to a seat. */
  private broadcast(room: ServerRoom): void {
    const state = toRoomState(room);
    for (const ws of this.ctx.getWebSockets()) {
      const attachment = ws.deserializeAttachment() as SocketAttachment | null;
      if (attachment?.playerId) send(ws, { t: 'state', state });
    }
  }

  /** Seat ids that have at least one open socket, ignoring `except`. */
  private liveSeatIds(except?: WebSocket): Set<string> {
    const ids = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || ws.readyState !== WebSocket.OPEN) continue;
      const attachment = ws.deserializeAttachment() as SocketAttachment | null;
      if (attachment?.playerId) ids.add(attachment.playerId);
    }
    return ids;
  }

  /**
   * Send a private `secret` to every socket owned by `playerId` — a player may
   * have more than one live socket (second tab, overlapping reconnect), and
   * all of them must see the same secret.
   */
  private sendSecret(playerId: string, secret: SecretAssignment | null): void {
    for (const ws of this.ctx.getWebSockets()) {
      const attachment = ws.deserializeAttachment() as SocketAttachment | null;
      if (attachment?.playerId === playerId) {
        send(ws, { t: 'secret', secret });
      }
    }
  }
}

// ----------------------------- helpers -----------------------------

/** A trimmed string from untrusted JSON, or '' if it isn't a string. */
function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** A fresh public seat id. Random so it reveals nothing about the token. */
function newSeatId(): string {
  return crypto.randomUUID();
}

/** JSON.stringify a server message and send it (swallowing dead-socket errors). */
function send(ws: WebSocket, msg: ServerMsg): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    /* socket already closing — ignore */
  }
}

/** Build a JSON `Response` with the given status. */
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
