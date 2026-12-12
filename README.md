# Star Trek — LCARS Tactical

A modern, LCARS-style remake of the classic **Super Star Trek**. You command the
Enterprise across an 8×8 galaxy, hunting hostile ships quadrant by quadrant,
managing energy, shields, phasers and photon torpedoes, and docking at starbases
to resupply — all before the stardate deadline runs out.

It is built on the event-driven game engine from the earlier retro port: the
engine emits events, and this version renders them on a modern tactical bridge.

## Play

- **Warp / Impulse** — set a course (1–8) and a distance to move.
- **Phasers** — spend energy units on hostiles in range.
- **Torpedo** — fire a photon torpedo along a course.
- **Shields** — divert energy to the shields before a fight.
- **L-R Scan** — chart the nine quadrants around you.
- **Dock / Repair** — move next to a starbase to dock, then repair and resupply.

The tactical display gives every object a distinct shape and letter as well as a
colour, so it reads the same regardless of colour vision.

## Develop

```bash
npm install
npm run dev     # local dev server
npm test        # Vitest unit tests for the engine
npm run build   # type-check + production build into dist/
```

Add `?seed=12345` to the URL to replay a fixed galaxy.

## Layout

- `src/game/` — the reused, UI-agnostic game engine (galaxy, combat, systems), fully unit-tested.
- `src/render/` — the tactical short-range-sensor radar.
- `src/lcars/` — the LCARS bridge: state rendering, commands and bridge-comms log.

## Respect to the masters

Built on the lineage of **Super Star Trek**, popularised by **David H. Ahl** in
*BASIC Computer Games*. Respect to the masters who wrote those original listings.
