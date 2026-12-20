import type {
  ClientMsg,
  ServerMsg,
  CreateRoomPayload,
  JoinRoomPayload,
  AckResult,
  RoomState,
  SecretAssignment,
  GameConfig,
} from '@spy/shared';
import { API_CREATE, API_JOIN, WS_PATH } from '@spy/shared';

// ============================================================================
// socket.io-compatible shim over a raw WebSocket + HTTP.
//
// Exposes the same surface the rest of the app already depends on:
//   - `socket` with `.connected`, `.on(event, handler)`, `.emit(event, payload?)`
//   - `createRoom(payload)` / `joinRoom(payload)` returning an AckResult.
//
// Create/join go over HTTP POST (need a synchronous ok/error + room code before
// a socket exists). All live game traffic rides a single WebSocket opened after
// a successful create/join. The socket auto-reconnects with backoff and re-binds
// the seat by re-sending `hello`, so the server resumes state + secret.
// ============================================================================

// ---- Event surface consumed by store.ts / screens ----

interface ErrorEvent {
  code: string;
  message?: string;
}

/** Maps each client-facing event name to its handler signature. */
interface ListenerMap {
  connect: () => void;
  disconnect: () => void;
  'room:state': (state: RoomState) => void;
  'you:secret': (secret: SecretAssignment | null) => void;
  'you:id': (playerId: string) => void;
  /** The room is gone (or we left it) — reset local game state, no reconnect. */
  'room:closed': () => void;
  error: (e: ErrorEvent) => void;
}

type EventName = keyof ListenerMap;

/**
 * Minimal socket.io-compatible surface. `on` is overloaded per event so handler
 * parameters are inferred at the call sites in store.ts. An explicit interface
 * (rather than `typeof socket`) is required because the object's methods return
 * the object itself, which would otherwise be a circular type.
 */
interface SpyShimSocket {
  readonly connected: boolean;
  on<K extends EventName>(event: K, handler: ListenerMap[K]): SpyShimSocket;
  emit(event: string, payload?: unknown): SpyShimSocket;
}

// ---- Module-level connection state ----

let ws: WebSocket | null = null;
/** The room + private seat token we're bound to; null when not in a room. */
let current: { code: string; token: string } | null = null;
/** Our public seat id, learned from the server's `id` message. */
let selfId: string | null = null;

/** Latest public state from the server. */
let lastState: RoomState | null = null;

/**
 * The last vote / 白板 guess we sent that the server hasn't reflected yet.
 * A message sent over a dying connection (or while offline) is lost without
 * any error, which used to leave the vote screen locked on a vote the server
 * never got. After a reconnect re-binds the seat, the first state tells us
 * whether it landed; if not, and it's still the same ballot, it is sent again
 * (never into a later ballot).
 */
let pendingAction: {
  msg: Extract<ClientMsg, { t: 'vote' } | { t: 'blankGuess' }>;
  /** {@link ballotOf} the state it was cast in. */
  ballot: string;
  /** The socket it went out on; null if it couldn't be sent at all. */
  sentOn: WebSocket | null;
} | null = null;
/** True between a fresh `id` (seat re-bound) and the state that follows it. */
let justBound = false;

/** Identifies one ballot: a round's vote, its PK runoff, or a 白板 guess. */
function ballotOf(state: RoomState | null): string {
  if (!state) return '';
  return `${state.round}|${state.phase}|${state.pk?.join(',') ?? ''}`;
}
/** Set when the user deliberately leaves so the close handler won't reconnect. */
let intentionalClose = false;

let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
const RECONNECT_BASE_MS = 500;
const RECONNECT_FACTOR = 1.5;
const RECONNECT_MAX_MS = 5000;
let reconnectDelay = RECONNECT_BASE_MS;

// Registered handlers, supporting multiple per event.
const listeners: { [K in EventName]: Array<ListenerMap[K]> } = {
  connect: [],
  disconnect: [],
  'room:state': [],
  'you:secret': [],
  'you:id': [],
  'room:closed': [],
  error: [],
};

// ---- Session persistence (survive full page reloads) ----
//
// The WebSocket dies on reload, but the seat survives on the server (claimed
// by this device's private token). Remembering {code, name} lets the app silently
// re-join the same room on boot instead of dumping the player back on Home.

const SESSION_KEY = 'spy:session';

interface StoredSession {
  code: string;
  name: string;
}

function saveSession(session: StoredSession): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    /* private mode etc. — resume just won't work */
  }
}

function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

function getSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.code !== 'string' || typeof parsed.name !== 'string') {
      return null;
    }
    return { code: parsed.code, name: parsed.name };
  } catch {
    return null;
  }
}

function emitLocal<K extends EventName>(
  event: K,
  ...args: Parameters<ListenerMap[K]>
): void {
  // Copy to be safe against handlers that mutate the list.
  for (const handler of listeners[event].slice()) {
    (handler as (...a: Parameters<ListenerMap[K]>) => void)(...args);
  }
}

// ---- WebSocket lifecycle ----

function wsUrl(code: string): string {
  const base = location.origin.replace(/^http/, 'ws');
  return `${base}${WS_PATH}?code=${encodeURIComponent(code)}`;
}

function clearReconnectTimer(): void {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleReconnect(): void {
  if (intentionalClose || current === null) return;
  if (reconnectTimer !== null) return;

  const delay = reconnectDelay;
  reconnectDelay = Math.min(reconnectDelay * RECONNECT_FACTOR, RECONNECT_MAX_MS);

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (intentionalClose || current === null) return;
    openSocket(current.code);
  }, delay);
}

/** (Re)open the WebSocket for `code`, wiring all lifecycle handlers. */
function openSocket(code: string): void {
  // Guard against double-connect: detach + close any existing socket first.
  if (ws) {
    const stale = ws;
    ws = null;
    stale.onopen = null;
    stale.onmessage = null;
    stale.onclose = null;
    stale.onerror = null;
    try {
      stale.close();
    } catch {
      // ignore
    }
  }

  const sock = new WebSocket(wsUrl(code));
  ws = sock;

  sock.onopen = () => {
    if (ws !== sock) return; // superseded by a newer socket
    // Successful connection — reset backoff for the next disconnect.
    reconnectDelay = RECONNECT_BASE_MS;
    const token = current?.token;
    if (token) {
      send({ t: 'hello', token });
    }
    emitLocal('connect');
  };

  sock.onmessage = (ev) => {
    if (ws !== sock) return;
    let msg: ServerMsg;
    try {
      msg = JSON.parse(ev.data as string) as ServerMsg;
    } catch {
      return; // ignore malformed frames
    }
    switch (msg.t) {
      case 'state':
        reconcilePending(msg.state);
        emitLocal('room:state', msg.state);
        break;
      case 'secret':
        emitLocal('you:secret', msg.secret);
        break;
      case 'id':
        selfId = msg.playerId;
        justBound = true;
        emitLocal('you:id', msg.playerId);
        break;
      case 'error':
        // A rejected vote/guess must not be re-sent after the next reconnect.
        pendingAction = null;
        emitLocal('error', { code: msg.code, message: msg.message });
        break;
    }
  };

  sock.onclose = (ev) => {
    if (ws !== sock) return; // a newer socket already took over
    ws = null;
    // Terminal closes (the room no longer exists, or the server confirmed our
    // leave): stop reconnecting and tell the app to reset, instead of
    // hammering a dead room forever.
    if (ev.reason === 'room_not_found' || ev.reason === 'left') {
      intentionalClose = true;
      current = null;
      selfId = null;
      lastState = null;
      pendingAction = null;
      clearSession();
      emitLocal('disconnect');
      emitLocal('room:closed');
      return;
    }
    emitLocal('disconnect');
    scheduleReconnect();
  };

  sock.onerror = () => {
    if (ws !== sock) return;
    // Surface as a close so the reconnect path handles it uniformly.
    try {
      sock.close();
    } catch {
      // ignore
    }
  };
}

/**
 * Drop `pendingAction` once the server state shows it landed (or no longer
 * applies); re-send it if this is the first state after a re-bind and it
 * didn't go out on the current socket.
 */
function reconcilePending(state: RoomState): void {
  lastState = state;
  const rebound = justBound;
  justBound = false;
  if (!pendingAction) return;

  const me = state.players.find((p) => p.id === selfId);
  let stillNeeded = ballotOf(state) === pendingAction.ballot;
  const msg = pendingAction.msg;
  if (!stillNeeded) {
    // A later ballot: the old vote must not land there.
  } else if (msg.t === 'vote') {
    const targetId = msg.targetId;
    const target = state.players.find((p) => p.id === targetId);
    stillNeeded =
      state.phase === 'vote' && !!me?.alive && !me.hasVoted && !!target?.alive;
  } else {
    stillNeeded =
      state.phase === 'blankGuess' && state.eliminated?.playerId === selfId;
  }

  if (!stillNeeded) pendingAction = null;
  else if (rebound && pendingAction.sentOn !== ws) sendPending();
}

/** Send `pendingAction`, remembering which socket carried it. */
function sendPending(): void {
  if (!pendingAction) return;
  if (send(pendingAction.msg)) pendingAction.sentOn = ws;
}

/** Open a fresh connection for a known seat. */
function connect(code: string, token: string): void {
  current = { code, token };
  selfId = null;
  lastState = null;
  pendingAction = null;
  intentionalClose = false;
  reconnectDelay = RECONNECT_BASE_MS;
  clearReconnectTimer();
  openSocket(code);
}

/** Send if the socket is open; returns whether it was handed to the socket. */
function send(msg: ClientMsg): boolean {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
    return true;
  }
  return false;
}

/** Deliberately tear down the connection and stop auto-reconnect. */
function leave(): void {
  intentionalClose = true;
  clearReconnectTimer();
  current = null;
  selfId = null;
  lastState = null;
  pendingAction = null;
  clearSession();
  reconnectDelay = RECONNECT_BASE_MS;
  if (ws) {
    const stale = ws;
    ws = null;
    stale.onopen = null;
    stale.onmessage = null;
    stale.onclose = null;
    stale.onerror = null;
    try {
      stale.close();
    } catch {
      // ignore
    }
  }
}

// ---- socket.io-compatible public object ----

export const socket: SpyShimSocket = {
  get connected(): boolean {
    return ws !== null && ws.readyState === WebSocket.OPEN;
  },

  on<K extends EventName>(event: K, handler: ListenerMap[K]): SpyShimSocket {
    listeners[event].push(handler);
    return socket;
  },

  emit(event: string, payload?: unknown): SpyShimSocket {
    switch (event) {
      case 'game:config':
        send({
          t: 'config',
          config: (payload as { config: Partial<GameConfig> }).config,
        });
        break;
      case 'game:start':
        send({ t: 'start' });
        break;
      case 'phase:next':
        send({ t: 'phaseNext' });
        break;
      case 'reveal:seen':
        send({ t: 'seen' });
        break;
      case 'game:vote':
        pendingAction = {
          msg: { t: 'vote', targetId: (payload as { targetId: string }).targetId },
          ballot: ballotOf(lastState),
          sentOn: null,
        };
        sendPending();
        break;
      case 'blank:guess':
        pendingAction = {
          msg: { t: 'blankGuess', guess: (payload as { guess: string }).guess },
          ballot: ballotOf(lastState),
          sentOn: null,
        };
        sendPending();
        break;
      case 'game:restart':
        send({ t: 'restart' });
        break;
      case 'room:leave':
        send({ t: 'leave' });
        leave();
        break;
    }
    return socket;
  },
};

// ---- HTTP create / join ----

async function postAck(path: string, body: unknown): Promise<AckResult> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as AckResult;
    return data;
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

/** Create a room over HTTP; on success, open the live WebSocket. */
export async function createRoom(payload: CreateRoomPayload): Promise<AckResult> {
  const result = await postAck(API_CREATE, payload);
  if (result.ok && result.code) {
    saveSession({ code: result.code, name: payload.name });
    connect(result.code, payload.token);
  }
  return result;
}

/** Join an existing room over HTTP; on success, open the live WebSocket. */
export async function joinRoom(payload: JoinRoomPayload): Promise<AckResult> {
  const result = await postAck(API_JOIN, payload);
  if (result.ok) {
    saveSession({ code: payload.code, name: payload.name });
    connect(payload.code, payload.token);
  }
  return result;
}

/**
 * The session a reload would resume, if any. Opened from an invite link / QR
 * for a different room: that's where the player wants to go, so the old room
 * is not resumed.
 */
function resumableSession(): StoredSession | null {
  const session = getSession();
  if (!session) return null;
  const linked = new URLSearchParams(location.search).get('code')?.trim().toUpperCase();
  if (linked && linked !== session.code.toUpperCase()) return null;
  return session;
}

/** True when the app is about to re-join a room on boot (show "rejoining", not Home). */
export function hasResumableSession(): boolean {
  return resumableSession() !== null;
}

/**
 * Try to re-join the room recorded in the last session (page reload / PWA
 * relaunch). Silent: a stale or missing session just clears itself. Returns
 * true when a resume was attempted successfully.
 */
export async function resumeSession(token: string): Promise<boolean> {
  const session = resumableSession();
  if (!session) {
    clearSession();
    return false;
  }
  const result = await joinRoom({ token, code: session.code, name: session.name });
  if (!result.ok) {
    clearSession();
    return false;
  }
  return true;
}
