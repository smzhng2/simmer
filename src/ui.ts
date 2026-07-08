import { Recipe, PRESETS, parseCookTime, parseIngredients, MAX_INGREDIENTS, formatTime, describeDuration } from './recipe';

export type Phase = 'entry' | 'prep' | 'cooking' | 'done';

export interface UiCallbacks {
  onStartPrep: (recipe: Recipe) => void;
  onStartCook: () => void;
  onCancelCook: () => void;
  onCookAgain: () => void;
  onBackToEntry: () => void;
  onToggleMute: () => boolean; // returns new muted state
}

function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`missing #${id}`);
  return e as T;
}

export class Ui {
  private entryPanel = el<HTMLElement>('entry-panel');
  private prepPanel = el<HTMLElement>('prep-panel');
  private cookHud = el<HTMLElement>('cook-hud');
  private donePanel = el<HTMLElement>('done-panel');
  private nameInput = el<HTMLInputElement>('recipe-name');
  private timeInput = el<HTMLInputElement>('cook-time');
  private ingredientsInput = el<HTMLTextAreaElement>('ingredients');
  private entryError = el<HTMLElement>('entry-error');
  private checklist = el<HTMLUListElement>('checklist');
  private prepProgress = el<HTMLElement>('prep-progress');
  private startCookBtn = el<HTMLButtonElement>('start-cook');
  private timerEl = el<HTMLElement>('timer');
  private progressFill = el<HTMLElement>('progress-fill');
  private muteBtn = el<HTMLButtonElement>('mute');
  private lastTimerText = '';

  constructor(callbacks: UiCallbacks, initialMuted: boolean) {
    el<HTMLButtonElement>('start-prep').addEventListener('click', () => {
      const recipe = this.readRecipe();
      if (recipe) callbacks.onStartPrep(recipe);
    });
    this.startCookBtn.addEventListener('click', () => callbacks.onStartCook());
    el<HTMLButtonElement>('cancel-cook').addEventListener('click', () => callbacks.onCancelCook());
    el<HTMLButtonElement>('cook-again').addEventListener('click', () => callbacks.onCookAgain());
    el<HTMLButtonElement>('back-to-entry').addEventListener('click', () => callbacks.onBackToEntry());
    this.muteBtn.addEventListener('click', () => {
      this.setMuteIcon(callbacks.onToggleMute());
    });
    this.setMuteIcon(initialMuted);

    const presetWrap = el<HTMLElement>('preset-buttons');
    for (const preset of PRESETS) {
      const btn = document.createElement('button');
      btn.className = 'preset-chip';
      btn.textContent = preset.name;
      btn.addEventListener('click', () => this.fillEntry(preset));
      presetWrap.appendChild(btn);
    }
  }

  private readRecipe(): Recipe | null {
    const name = this.nameInput.value.trim() || "Tonight's pot";
    const cookSeconds = parseCookTime(this.timeInput.value);
    if (cookSeconds === null) {
      this.showError('Give me a cook time — like "20 min", "1:30", or "90s".');
      return null;
    }
    if (cookSeconds > 12 * 3600) {
      this.showError("That's more than 12 hours — did you mean minutes?");
      return null;
    }
    const ingredients = parseIngredients(this.ingredientsInput.value);
    if (ingredients.length === 0) {
      this.showError('List at least one ingredient (one per line).');
      return null;
    }
    if (ingredients.length > MAX_INGREDIENTS) {
      this.showError(`Keep it to ${MAX_INGREDIENTS} ingredients — this is a one-pot app.`);
      return null;
    }
    this.entryError.classList.add('hidden');
    return { name, cookSeconds, ingredients };
  }

  private showError(msg: string): void {
    this.entryError.textContent = msg;
    this.entryError.classList.remove('hidden');
  }

  fillEntry(recipe: Recipe): void {
    this.nameInput.value = recipe.name;
    this.timeInput.value = formatTimeInput(recipe.cookSeconds);
    this.ingredientsInput.value = recipe.ingredients.join('\n');
    this.entryError.classList.add('hidden');
  }

  showPhase(phase: Phase): void {
    this.entryPanel.classList.toggle('hidden', phase !== 'entry');
    this.prepPanel.classList.toggle('hidden', phase !== 'prep');
    this.cookHud.classList.toggle('hidden', phase !== 'cooking');
    this.donePanel.classList.toggle('hidden', phase !== 'done');
  }

  buildChecklist(names: string[], colors: string[], checked: Set<number>): void {
    this.checklist.innerHTML = '';
    names.forEach((name, i) => {
      const li = document.createElement('li');
      li.dataset.index = String(i);
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = colors[i];
      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = name;
      const check = document.createElement('span');
      check.className = 'check';
      check.textContent = '✓';
      li.append(dot, label, check);
      if (checked.has(i)) li.classList.add('checked', 'no-anim');
      this.checklist.appendChild(li);
    });
  }

  checkItem(index: number): void {
    const li = this.checklist.querySelector<HTMLLIElement>(`li[data-index="${index}"]`);
    li?.classList.add('checked');
  }

  setPrepState(recipeName: string, done: number, total: number): void {
    el<HTMLElement>('prep-recipe-name').textContent = recipeName;
    this.prepProgress.textContent = done === 0 ? `${total} to go` : `${done} of ${total} in the pot`;
    const ready = done >= total;
    this.startCookBtn.disabled = !ready;
    this.startCookBtn.textContent = ready ? 'Start cooking 🔥' : 'Start cooking';
    this.startCookBtn.classList.toggle('ready', ready);
  }

  setCookState(recipeName: string): void {
    el<HTMLElement>('cook-recipe-name').textContent = recipeName;
  }

  setTimer(remainingSeconds: number, fracRemaining: number, urgent: boolean): void {
    const text = formatTime(remainingSeconds);
    if (text !== this.lastTimerText) {
      this.lastTimerText = text;
      this.timerEl.textContent = text;
    }
    this.timerEl.classList.toggle('urgent', urgent);
    this.progressFill.style.width = `${(1 - fracRemaining) * 100}%`;
  }

  setDone(recipeName: string, cookSeconds: number): void {
    el<HTMLElement>('done-sub').textContent = `${recipeName} — ${describeDuration(cookSeconds)}, right on time.`;
  }

  setMuteIcon(muted: boolean): void {
    this.muteBtn.textContent = muted ? '🔕' : '🔔';
    this.muteBtn.title = muted ? 'sound off — click to unmute' : 'sound on — click to mute';
  }
}

function formatTimeInput(seconds: number): string {
  if (seconds % 60 === 0) return `${seconds / 60} min`;
  return formatTime(seconds);
}
