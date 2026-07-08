import './styles.css';
import * as THREE from 'three';
import { Kitchen } from './kitchen';
import { Effects } from './effects';
import { DragController, DragItemInit } from './drag';
import { Ambient } from './ambient';
import { Ui, Phase } from './ui';
import { Recipe, formatTime } from './recipe';
import { specForName, buildIngredientMesh, ShapeSpec } from './shapes';
import { audio } from './audio';

interface Session {
  phase: Phase;
  recipe: Recipe | null;
  dropped: number[];
  endTime?: number;
  total?: number;
}

const SESSION_KEY = 'simmer.session';

function loadSession(): Session {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Session;
      if (s && typeof s.phase === 'string') return { ...s, dropped: s.dropped ?? [] };
    }
  } catch {
    /* corrupted -> fresh */
  }
  return { phase: 'entry', recipe: null, dropped: [] };
}

function saveSession(s: Session): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
}

// ---------- setup ----------

// Unlock audio on the first gesture anywhere, so the completion chime can
// play even if the user never touched the canvas after a mid-cook reload.
document.addEventListener('pointerdown', () => audio.unlock(), { capture: true });

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const kitchen = new Kitchen(canvas);
const effects = new Effects(kitchen.scene);
const drag = new DragController(kitchen, effects);
const ambient = new Ambient(kitchen, effects);

let session = loadSession();
let specs: ShapeSpec[] = [];
let doneCelebrated = false;

const ui = new Ui(
  {
    onStartPrep: (recipe) => {
      session = { phase: 'prep', recipe, dropped: [] };
      saveSession(session);
      enterPrep();
    },
    onStartCook: startCook,
    onCancelCook: () => resetTo({ phase: 'entry', recipe: session.recipe, dropped: [] }),
    onCookAgain: () => resetTo({ phase: 'entry', recipe: session.recipe, dropped: [] }),
    onBackToEntry: () => resetTo({ phase: 'entry', recipe: session.recipe, dropped: [] }),
    onToggleMute: () => {
      audio.setMuted(!audio.muted);
      return audio.muted;
    },
  },
  audio.muted
);

function resetTo(next: Session): void {
  saveSession(next);
  location.reload();
}

// ---------- broth color: a data-driven blend of what's in the pot ----------

function brothColor(cookedProgress: number): THREE.Color {
  const c = kitchen.brothBaseColor.clone();
  if (session.dropped.length > 0 && specs.length > 0) {
    const mix = new THREE.Color(0, 0, 0);
    for (const i of session.dropped) {
      const spec = specs[i];
      if (spec) mix.add(new THREE.Color(spec.color));
    }
    mix.multiplyScalar(1 / session.dropped.length);
    c.lerp(mix, Math.min(0.55, session.dropped.length * 0.09 + 0.1));
  }
  // deepen as the cook progresses — the pot visibly "becomes" the dish
  const deep = c.clone().multiplyScalar(0.62);
  c.lerp(deep, cookedProgress * 0.8);
  return c;
}

function applyBrothColor(cookedProgress: number): void {
  const c = brothColor(cookedProgress);
  kitchen.setBrothColor(c);
  effects.setBrothColor(c);
}

// ---------- phases ----------

function enterEntry(): void {
  ui.showPhase('entry');
  if (session.recipe) ui.fillEntry(session.recipe);
  drag.enabled = false;
  ambient.idle();
  kitchen.lidTo('counter', false);
}

function buildDragItems(recipe: Recipe): DragItemInit[] {
  specs = recipe.ingredients.map(specForName);
  const homes = kitchen.slotPositions(recipe.ingredients.length);
  return recipe.ingredients.map((name, index) => ({
    name,
    index,
    mesh: (() => {
      const m = buildIngredientMesh(name, specs[index]);
      m.scale.setScalar(0.62 * specs[index].size);
      return m;
    })(),
    home: homes[index],
    mass: specs[index].size,
    color: new THREE.Color(specs[index].color),
  }));
}

function enterPrep(): void {
  const recipe = session.recipe!;
  const items = buildDragItems(recipe);
  const droppedSet = new Set(session.dropped);
  drag.setIngredients(items, droppedSet);
  drag.enabled = true;
  drag.onDrop = (item) => {
    if (!session.dropped.includes(item.index)) session.dropped.push(item.index);
    saveSession(session);
    ui.checkItem(item.index);
    ui.setPrepState(recipe.name, session.dropped.length, recipe.ingredients.length);
    applyBrothColor(0);
  };
  ui.buildChecklist(
    recipe.ingredients,
    specs.map((s) => s.color),
    droppedSet
  );
  ui.setPrepState(recipe.name, session.dropped.length, recipe.ingredients.length);
  ui.showPhase('prep');
  kitchen.lidTo('counter', false);
  ambient.idle();
  applyBrothColor(0);
}

function startCook(): void {
  const recipe = session.recipe!;
  session = {
    ...session,
    phase: 'cooking',
    endTime: Date.now() + recipe.cookSeconds * 1000,
    total: recipe.cookSeconds,
  };
  saveSession(session);
  drag.enabled = false;
  ui.setCookState(recipe.name);
  ui.showPhase('cooking');
  audio.lidPop();
  kitchen.lidTo('pot', true);
}

function enterCookingRestored(): void {
  const recipe = session.recipe!;
  specs = recipe.ingredients.map(specForName);
  drag.enabled = false;
  ui.setCookState(recipe.name);
  ui.showPhase('cooking');
  kitchen.lidTo('pot', false);
  applyBrothColor(cookedProgress());
}

function cookedProgress(): number {
  if (!session.endTime || !session.total) return 0;
  const remaining = (session.endTime - Date.now()) / 1000;
  return THREE.MathUtils.clamp(1 - remaining / session.total, 0, 1);
}

function remainingSeconds(): number {
  return session.endTime ? (session.endTime - Date.now()) / 1000 : 0;
}

function finishCook(celebrate: boolean): void {
  if (session.phase === 'done') return;
  session = { ...session, phase: 'done' };
  saveSession(session);
  doneCelebrated = !celebrate;
  const recipe = session.recipe!;
  ui.setDone(recipe.name, session.total ?? recipe.cookSeconds);
  applyBrothColor(1);

  if (celebrate) {
    doneCelebrated = true;
    ui.setTimer(0, 0, false);
    kitchen.popLid();
    audio.lidPop();
    kitchen.flash();
    effects.steamBurst(34);
    effects.ripple(kitchen.potGroup.position.x, 0, 1.4);
    window.setTimeout(() => audio.chime(), 140);
    window.setTimeout(() => ui.showPhase('done'), 950);
  } else {
    // page loaded after the cook already finished — settle, don't startle
    kitchen.lidTo('counter', false);
    ui.showPhase('done');
  }
}

function enterDoneRestored(): void {
  const recipe = session.recipe!;
  specs = recipe.ingredients.map(specForName);
  ui.setDone(recipe.name, session.total ?? recipe.cookSeconds);
  ui.showPhase('done');
  kitchen.lidTo('counter', false);
  applyBrothColor(1);
  doneCelebrated = true;
}

// ---------- boot ----------

switch (session.phase) {
  case 'prep':
    if (session.recipe) enterPrep();
    else enterEntry();
    break;
  case 'cooking':
    if (session.recipe && session.endTime) {
      if (remainingSeconds() <= 0) {
        specs = session.recipe.ingredients.map(specForName);
        finishCook(false);
      } else {
        enterCookingRestored();
      }
    } else enterEntry();
    break;
  case 'done':
    if (session.recipe) enterDoneRestored();
    else enterEntry();
    break;
  default:
    enterEntry();
}

// ---------- main loop ----------

let last = performance.now();

function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  drag.update(dt);

  if (session.phase === 'cooking' && session.endTime && session.total) {
    const remaining = remainingSeconds();
    if (remaining <= 0) {
      finishCook(true);
    } else {
      const frac = THREE.MathUtils.clamp(remaining / session.total, 0, 1);
      ui.setTimer(remaining, frac, remaining <= Math.min(60, session.total * 0.15));
      ambient.updateCooking(dt, remaining, session.total);
      // broth slowly deepens under the lid (revealed at the pop)
      if (Math.floor(now / 2000) !== Math.floor((now - dt * 1000) / 2000)) {
        applyBrothColor(1 - frac);
      }
    }
  } else if (session.phase === 'done') {
    ambient.updateDone(dt);
  }

  effects.update(dt);
  kitchen.update(dt);
  kitchen.render();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// Dev-only hook so automated tests can locate 3D items in screen space.
if (import.meta.env.DEV) {
  const project = (v: THREE.Vector3) => {
    const p = v.clone().project(kitchen.camera);
    return {
      x: ((p.x + 1) / 2) * window.innerWidth,
      y: ((1 - p.y) / 2) * window.innerHeight,
    };
  };
  (window as any).__simmer = {
    phase: () => session.phase,
    remaining: () => remainingSeconds(),
    items: () =>
      drag.snapshot().map((i) => ({
        name: i.name,
        index: i.index,
        state: i.state,
        screen: project(i.position.clone().setY(i.position.y + 0.2)),
      })),
    // aim point for drags: the pot mouth at lift-plane height
    pot: () => project(new THREE.Vector3(1.5, 2.05, 0)),
  };
}

// Background safety net: rAF pauses in hidden tabs, but the cook must still
// finish on time (the ring is the whole point). Also keeps the tab title live.
window.setInterval(() => {
  if (session.phase === 'cooking' && session.endTime) {
    const remaining = remainingSeconds();
    if (remaining <= 0) {
      finishCook(true);
    } else {
      document.title = `${formatTime(remaining)} · Simmer`;
    }
  } else if (session.phase === 'done' && doneCelebrated) {
    document.title = Math.floor(Date.now() / 900) % 2 === 0 ? '🍲 It’s ready!' : '⏰ Simmer';
  } else {
    document.title = 'Simmer';
  }
}, 500);
