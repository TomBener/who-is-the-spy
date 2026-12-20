# 谁是卧底 / Who is the Spy

A multi-device party game for playing **谁是卧底 (Who is the Spy)** face-to-face — **each player joins from their own phone**. Bilingual (中文 / English), mobile-first, installable as a PWA.

## How it works

- One player **creates a room** and shares a 4-letter code / QR.
- Everyone **joins from their own phone** and enters a name.
- The host configures the game (player count is automatic, number of **undercover** spies, optional **白板 / Mr.White**, word category) and starts.
- Each phone privately receives **only its own secret word** — not even its own side (civilian vs undercover); only 白板 knows, because it gets no word. The server never sends the full identity map, so opening devtools can't reveal the spy.
- Players describe their word out loud in turn, then **vote** in-app. The app reveals the eliminated player's **role only** (their word stays secret, or the spies would learn the civilian word) and checks win conditions.
- **Ties go to a PK runoff:** the tied players describe once more and everyone votes again, only among them. If the runoff ties too (or nobody votes), no one is out and a new round starts.
- When the game ends, everyone sees both words and every player's role.

## Architecture

A Cloudflare Worker (one Durable Object per room) + a React SPA, sharing one TypeScript contract.

```
who-is-the-spy/
├─ shared/   @spy/shared — types + HTTP/WS message contract + category metadata (no answers)
├─ worker/   @spy/worker — Cloudflare Worker + RoomDO Durable Object: room manager, server-authoritative word dealing, game state machine, word bank; also serves the built SPA
└─ client/   @spy/client — React + Vite + TS + Tailwind + i18next: mobile-first UI, PWA
```

Room create/join go over HTTP POST (`/api/create`, `/api/join`); all live game traffic rides a native WebSocket (`/ws?code=XXXX`) into the room's Durable Object, which persists state to DO storage (hibernation-safe).

**Design rule:** role/word assignment is *server-authoritative*. The server sends each socket only its own `secret` message (its word, never its role); the broadcast `state` never contains anyone's word, and no role except an eliminated player's, until the game ends.

**Seat identity:** each device keeps a private random `token` (localStorage) that create/join/`hello` send to claim a seat. Everyone else only ever sees the seat's public id, which the server issues separately, so a public id read from a broadcast can't be used to take over someone's seat or read their word. Rooms saved before tokens existed are discarded on load.

## Develop

```sh
npm install            # installs all workspaces
npm run dev            # wrangler dev on :8787, client (Vite) on :5173 with /api + /ws proxied
```

Open http://localhost:5173 on several devices/tabs on the same network.

## Production

```sh
npm run deploy         # builds the client into client/dist, then deploys the Worker (serves SPA + API)
```

Every push to `main` runs the same deploy in GitHub Actions (`.github/workflows/deploy.yml`), using the repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. A push that changes only Markdown files does not deploy.

## Status

v1 scope: create/join room · private per-phone word · in-app voting + auto win-detection · 白板/Mr.White role · built-in bilingual word bank.
Deferred: AI-generated word pairs (Claude) — the intended differentiator, added later behind a server endpoint.
