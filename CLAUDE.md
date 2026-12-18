# AFTERGLOW — project brief for Claude Code

## What it is
AFTERGLOW turns a scattered group (family/friends in different cities) into one shared festive
celebration: an AI-hosted, multi-player experience everyone joins from their phone browser.
Built solo for the WeMakeDevs × AWS "Winter Hacks" hackathon (theme: winter & festive season).
Deadline: Sun 20 Dec 2026, midnight IST. A working core beats extra features.

## Core flow
1. Host types one sentence ("New Year's Eve with my family, 4 of us in 3 cities, 40 mins").
2. Context Engine extracts occasion, group, participants, duration, remote, tone (AI → JSON).
3. Generation Engine writes ONE experience (title, premise, host persona, roles, 4 stages, finale).
4. Feasibility checks (deterministic): fits time, phone-only, no cost, 2–8 players.
5. Host opens a room → 6-char room code + join link. Guests join by name, get a role.
6. Play the 4 fixed stage types; AI writes each stage's content from what players submitted.
7. Finale: a shareable keepsake card (e.g. "The 2027 Time Capsule").

Flagship demo experience: "The Year We Had" (New Year's Eve).

## Fixed stage skeleton (AI writes content, backend controls order)
- gather: each player privately writes something (e.g. a real 2026 moment) → AI weaves a story
- decoy: AI adds ONE invented entry in the same style → everyone votes which is fake → reveal
- twist: AI creates a surprise built from what players wrote, with a role-specific prompt each
- gift: each player writes something for one assigned other player (e.g. a 2027 prophecy)
- finale: AI writes headline, short story using real details, 3 highlights, closing line

## Architecture rules (important)
- Backend owns ALL state. Room = state machine: lobby → input → thinking → reveal → … → finale.
- The AI never decides WHEN things happen, only WHAT the content says.
- Every AI output is parsed into a Pydantic model. Invalid → retry once → deterministic fallback.
- Fallback content is labelled `source: "fallback"` and the UI shows it honestly. Never fake AI.
- AI is called through ONE module (`backend/app/ai.py`) using Strands Agents (AWS open source).
  Provider via env: `AI_PROVIDER=gemini` now; `bedrock` later. No other file calls a model.
- Storage behind ONE interface (`backend/app/store.py`): in-memory now, DynamoDB later.
- Multiplayer sync = polling `GET /api/rooms/{code}` every ~1.5s. No websockets.
- Player identity: player_id + token in localStorage per room. Two browsers = two players.
- API returns a per-player view: never leak others' private submissions or the decoy's author.

## Stack
- frontend/: React + Vite + TypeScript + Tailwind CSS + Framer Motion + react-router
- backend/: Python 3.11+, FastAPI, Pydantic v2, strands-agents[gemini], python-dotenv, uvicorn
- Windows dev machine (PowerShell). Venv at backend/.venv.

## Design direction
Premium, cinematic, warm — "a lantern-lit winter night". Dark warm-ink background, ONE warm
amber/ember accent, elegant serif display font + clean sans body, subtle film grain, restrained
meaningful motion. Phone-first (players are on phones), then desktop.
AVOID: generic AI purple gradients, glassmorphism, card grids everywhere, dashboard layouts,
chatbot UIs, emoji-heavy UI, clutter. Every screen should feel like entering a world, not a form.

## Working rules
- Commit small and often (after each working step), conventional messages
  (feat:, fix:, chore:, style:, docs:, test:). Push at the end of every phase.
- NEVER commit .env or any key. Keep .env.example updated.
- Don't read node_modules, .venv, dist or lock files. Keep explanations short.
- After each phase: run the app, verify it works, fix errors, then commit.
- Tests: Playwright scripts in tests/ run from the CLI (two browser contexts = two players).