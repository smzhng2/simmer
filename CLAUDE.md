# Simmer

A no-account, local-only web app for cooking along a recipe: drag 3D
ingredients into a pot, then a real wall-clock countdown runs with an
ambient "cooking is happening" scene, ending in a lid-pop + chime.

Stack: TypeScript + Vite + Three.js. No backend, no framework — a single
`requestAnimationFrame` loop drives a WebGL scene (`src/kitchen.ts`) while
plain DOM panels (`src/ui.ts`, `index.html`) handle text UI on top.

## Core loop (the entire scope — don't add to it)

`entry` (recipe form) → `prep` (drag ingredients into the pot) → `cooking`
(real countdown + ambient scene) → `done` (lid pop, chime, tab title
announces). State machine and persistence live in `src/main.ts`, keyed to
`localStorage['simmer.session']` so refresh/close-tab mid-cook resumes
correctly against the real elapsed time (`endTime` is a wall-clock
timestamp, not a tick count).

No accounts, no recipe library/search, no social features. Don't add entry
points beyond this loop.

## File map

- `src/recipe.ts` — recipe data shape, cook-time/ingredient text parsing, no UI/3D deps.
- `src/shapes.ts` — **data-driven** ingredient → 3D form mapping. A keyword
  table (`TABLE`) maps food words to a generic archetype (sphere/taper/leaf/
  chunk/etc.) + color; anything unmatched gets a deterministic procedural
  look hashed from the ingredient name. Never add per-ingredient special
  cases outside this table — the system must generalize from name/shape/cook
  time, not branch on specific foods.
- `src/kitchen.ts` — Three.js scene: lights, counter, stove, pot, lid
  (tween/pop physics), cutting board. Exposes `Kitchen.update(dt)` /
  `.render()` and small hooks (`setFlame`, `popLid`, `setLidJiggle`, etc.)
  that other modules drive.
- `src/effects.ts` — steam puffs, splashes, ripples, bubbles. Rate-driven
  (`steamRate`, `bubbleRate`) so callers describe *how much*, not *when*.
- `src/ambient.ts` — the "noticeable but not annoying" design: a slow
  breathing rhythm (~7.5s cycle) that quickens and the lid rattles only in
  the last stretch of the countdown, so "almost done" reads before the ring
  fires. This is the one part of the app the user reviewed and approved a
  direction for before it was built — see "Ambient scene design" below
  before changing its shape.
- `src/drag.ts` — the pot-drag interaction: spring-follow with per-item mass
  (lag/overshoot), fall/splash/sink on release over the pot, ballistic
  return-to-slot otherwise. Also exposes `window.__simmer` (dev-only, guarded
  by `import.meta.env.DEV`) for automated interaction testing — see below.
- `src/audio.ts` — all sound is synthesized WebAudio (oscillators/noise), no
  asset files. Muted state persists to `localStorage['simmer.muted']`.
- `src/ui.ts` — DOM panel wiring (entry form, prep checklist, cook HUD, done
  panel), no 3D.
- `src/main.ts` — wires everything together: state machine, session
  persistence, the real countdown, and the completion sequence.

## Ambient scene design (the one pre-aligned decision)

Approach chosen: **breathing rhythm + escalation**, not milestone events or
audio-by-default. Steam density breathes on a slow cycle throughout the
cook; in the final stretch of the countdown (window scales with total cook
time, clamped 12–45s) the breathing quickens and the lid rattles, so
"almost done" is legible at a glance before the timer hits zero. Audio is
opt-in via the reveal-moment chime, not a continuous ambient loop, to avoid
being annoying during focused work. Don't swap this design without
re-checking with the user — it was the one thing explicitly aligned on
before implementation.

## Testing without a human in the loop

The dev build exposes `window.__simmer` (see bottom of `src/main.ts`):
`phase()`, `remaining()`, `items()` (each with a projected `screen: {x,y}`
position), `pot()` (screen-space drop target). This exists so headless
browser scripts (puppeteer-core, already a devDependency) can drive real
pointer drags and read real timer state instead of guessing coordinates or
mocking the clock. Scratch driver/metrics scripts used during development
lived outside the repo (Claude's scratchpad); if you write new ones, keep
them out of `src/` and don't ship the `__simmer` hook's existence as a
public API.

The house rule that matters most for testing: the countdown must always be
real elapsed wall-clock time (`Date.now()` diff against a stored
`endTime`), never a fixed-length animation — verify this explicitly after
any change to the timer or ambient code, since it's easy to accidentally
reintroduce a tick-based approximation.

## Conventions

- No ingredient/recipe-specific if/else anywhere — new foods should look
  reasonable purely from `src/shapes.ts`'s keyword table + hash fallback.
- Ingredient model detail is intentionally low-poly/schematic, not
  photorealistic — effort went into drag feel and the stove scene instead.
- `npm run dev` / `npm run build` (build runs `tsc --noEmit` first) /
  `npm run typecheck`.
