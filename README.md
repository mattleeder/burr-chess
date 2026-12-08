# BurrChess

A full-stack chess platform built with React and Go — inspired by Lichess. Play rated games, track your history, and spectate live matches.

![TypeScript](https://img.shields.io/badge/TypeScript-React-blue)
![Go](https://img.shields.io/badge/backend-Go-00ADD8)
![SQLite](https://img.shields.io/badge/database-SQLite-teal)

## Features

- **Server-side move validation** — every move is verified by a Go chess engine before being accepted. The client can never submit an illegal move.
- **Elo-based matchmaking** — separate queues per time format (bullet, blitz, rapid etc.) so ratings stay meaningful across game types.
- **Live play over WebSockets** — moves, takeback requests, draw offers, and resignations are all transmitted in real time. Spectators are supported.
- **Optional accounts** — play immediately as a guest or create an account to track match history and an Elo rating over time.
- **Player profiles** — search for any registered player to view their profile and game history.

## Why I built it

I wanted a project that forced me to connect a React frontend to a real backend — not a toy API, but something with authentication, persistent state, real-time communication, and enough product complexity to make the architecture decisions matter. Chess was a good fit: the rules are well-defined, but building something that feels like a product (matchmaking, ratings, spectators) required thinking carefully about how the pieces fit together.

## Architecture

- **Go backend with `net/http`** — no framework. REST endpoints handle accounts, matchmaking, and game history. WebSocket connections handle live game state.
- **Server-side chess engine** — move legality is enforced on the server. The frontend sends intended moves; the backend validates and either applies or rejects them. Clients cannot cheat by modifying local state.
- **REST + WebSockets** — REST for everything stateless (auth, profiles, history), WebSockets for everything live (moves, offers, spectators). Each protocol does what it's suited for.
- **SQLite** — stores user accounts, Elo ratings, and match history. Straightforward and sufficient for the scale of a personal project.

## Getting started

```powershell
# Frontend & Backend
docker-compose up --build
```

Open `https://localhost/` to play.

![screenshot](./queue_demo.gif)

## Testing

Frontend unit tests (Vitest), from `frontend/`:

```powershell
npm test
```

Backend tests, from `backend/`:

```powershell
go test ./...
```

### End to end (Playwright)

The tests run in a browser on your machine against the app running in Docker, behind nginx at `https://localhost`. CI runs them the same way.

You need Docker running and signed in to the hardened images registry (`docker login dhi.io`). The test stack uses the same ports as the normal one, so stop that first.

Start the test stack from the repository root:

```powershell
docker compose -f docker-compose.e2e.yml up --build --wait frontend
```

Run the tests from `frontend/`. The first two commands are only needed once, or after dependencies change:

```powershell
npm ci
```

```powershell
npx playwright install chromium
```

```powershell
npm run e2e
```

Stop the test stack from the repository root:

```powershell
docker compose -f docker-compose.e2e.yml down
```

The test stack sets `DISABLE_AUTH_RATE_LIMIT=true`, because every test reaches the backend from nginx's address and would share one login limit. Never set it anywhere else.