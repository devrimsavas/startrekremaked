# Star Trek — The Romulan Encroachment

A modern remake of the classic **Super Star Trek** bridge game. It keeps the
original's experience — the cinematic opening, the bridge with its main viewer,
the crew, the mission against the Romulan fleet — and rebuilds the graphics with
a high-resolution, animated presentation.

The game opens the way it should: a priority-one message from Starfleet, Admiral
Hamilton's briefing on the viewscreen, then you take command. From the bridge you
command the Enterprise across the galaxy, hunting Romulan warbirds quadrant by
quadrant before the stardate deadline.

Built on the event-driven engine from the earlier retro port — the engine is
reused unchanged; only the presentation is new.

## Play

Every command works with **both the function/number keys and the mouse** — press
`1`–`0` (or `F1`–`F10`), or click the slot on the bottom bar.

- **Warp / Impulse** — set a course and distance to move.
- **Phasers / Torpedo** — attack Romulan warbirds in the quadrant.
- **Shields** — raise them before combat.
- **Scan** — long-range scan of the surrounding quadrants.
- **Dock** — beside a starbase, to repair and resupply.

## Develop

```bash
npm install
npm run dev     # local dev server
npm test        # Vitest unit tests for the engine
npm run build   # type-check + production build into dist/
```

Add `?seed=12345` to the URL to replay a fixed galaxy.

## Layout

- `src/game/` — the reused, UI-agnostic game engine, fully unit-tested.
- `src/view/` — the modern presentation hub: canvas stage, bridge chrome, starfield, sprites.
- `src/scenes/` — the cinematic intro and the bridge command loop.

## Respect to the masters

Built on the lineage of **Super Star Trek**, popularised by **David H. Ahl** in
*BASIC Computer Games*. Respect to the masters who wrote those original listings.
