# AFTERGLOW — project brief for Claude Code

## What it is
AFTERGLOW is a social-connection tool against holiday loneliness, for families and friends who are
apart. It doesn't replace the family call; it gives the call something to talk about. Everyone joins
from their phone browser, an AI host runs a short tap-based experience that sparks real conversation
on the call, and it ends with small promises that help them stay connected afterwards.
Built solo for the WeMakeDevs × AWS "Winter Hacks" hackathon (theme: winter & festive season).
Deadline: Sun 20 Dec 2026, midnight IST. A working core beats extra features.

## Core flow: "The Lantern Sorting" (format "sorting", every new experience)
1. Host types one sentence ("New Year's Eve with my family, 4 of us in 3 cities, 40 mins").
2. Context Engine extracts occasion, group, participants, duration, remote, tone (AI → JSON).
3. Generation (ONE AI call): title, host persona, 4 lantern types (name, essence, warm palette
   colour), 4 shared questions about lives/feelings/people (pick, this-or-that, 3-point scale; options
   ≤ ~8 words, each with hidden weights 0–3 per type), 4 "keep the glow" promises, keepsake name.
4. Feasibility (deterministic, `sorting_problems`): counts, kinds, weights, every type reachable.
   Fallback: hand-written New Year's Eve set.
5. Host opens a room → 6-char code + join link. Guests join by name (no roles in this format).
6. lobby → QUESTIONS (one per screen, lantern climbs per answer) → thinking (AI: one personal
   question per player contrasting their top two types) → PERSONAL + PREDICT (guess others' types,
   skippable) → thinking (scoring + AI: per player a reading citing ≥2 of their choices and a
   "say it out loud" question for the call) → SORTING reveal (one player at a time, burst into type
   colour, who guessed right, talk prompt; host taps Next) → KEEP THE GLOW (one promise for one
   person) → thinking (AI: group identity) → FINALE (constellation + threads, keepsake PNG, /k/:code
   share link).
7. Types are computed by `sorting.score` (sum of weights; tie-break: personal question, then type
   order). The AI never decides a type.
UI rules for this format: taps only (no textareas), ~25 words max per screen, host speaks one short
line per screen.

The original story format (gather → decoy → twist → gift, `format: "story"`) is still in code and
backend-tested, but no longer offered to new experiences.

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
- API returns a per-player view: never leak others' answers, the decoy's author, or anyone's type,
  reading or guesses before their turn in the reveal. Question weights never leave the server.

## Stack
- frontend/: React + Vite + TypeScript + Tailwind CSS + Framer Motion + react-router
- backend/: Python 3.11+, FastAPI, Pydantic v2, strands-agents[gemini], python-dotenv, uvicorn
- Windows dev machine (PowerShell). Venv at backend/.venv.

## Design direction
"Winter dusk": cozy, colourful, hand-crafted; Day → Night. Palette: cream #FBF3E8 (paper), ink
#2E1F2B, apricot #F6B98A, dusty rose #D98C8F, plum #4B2A4A, night #1E1A33 (plum-navy, never black),
window gold #F5C56B (lit windows and lanterns only). Colours are semantic (`bg fg fg-2 line accent
btn opt chosen`) and flip with `<html data-theme>` (`useTheme`). Day buttons: plum with cream text;
night buttons and selected options: gold with ink text; answer options are cream rectangles at night.
Type: Young Serif for headlines (`.headline` / `.display`, weight 400, no decorative italics),
Hanken Grotesk for UI text, normal-case small labels. Left-aligned 12-column grid, hairline rules.
Shapes: friendly 12–16px corners on frames, inputs, options and the keepsake (not pills). Paper
grain on cream surfaces only (`.grain`). Small hand-drawn touches: star, lantern mark, wavy rule.
Signature illustration (`components/scene/DuskScene.tsx`, flat SVG, no gradients): sky in solid
bands, a row of houses with different rooflines, gold windows with a small flat halo, lanterns
rising. Landing hero = the full scene; the room = plum-navy sky with the same rooftops along the
bottom and a last band of rose; the keepsake = a cream card with a dusk inset and the constellation.
The transition (`Dusk`, ~1.2s) is a sunset: bands shift apricot → rose → plum → night, windows switch
on one by one, then the lanterns light. Reduced motion: crossfade, static scene.
Motion: 200–300ms fades; the sunset is the one big moment; respect prefers-reduced-motion.
AVOID: glow fields, smooth gradients (esp. purple/blue), glassmorphism, particles outside the
room sky, letter-spaced uppercase labels, pills, drop shadows, centred hero layouts, marketing
copy, em-dash-heavy sentences, stock or AI images, Inter/Geist/Satoshi/General Sans/Instrument/
Cormorant/Playfair/Fraunces.

## Working rules
- Commit small and often (after each working step), conventional messages
  (feat:, fix:, chore:, style:, docs:, test:). Push at the end of every phase.
- NEVER commit .env or any key. Keep .env.example updated.
- Don't read node_modules, .venv, dist or lock files. Keep explanations short.
- After each phase: run the app, verify it works, fix errors, then commit.
- Tests: Playwright scripts in tests/ run from the CLI (two browser contexts = two players).