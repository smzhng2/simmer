export interface Recipe {
  name: string;
  cookSeconds: number;
  ingredients: string[];
}

export const MAX_INGREDIENTS = 12;

export const PRESETS: Recipe[] = [
  {
    name: 'Weeknight Ramen',
    cookSeconds: 4 * 60,
    ingredients: [
      'Ramen noodles',
      'Soft egg',
      'Green onion',
      'Shiitake mushrooms',
      'Bok choy',
      'Chili oil',
      'Nori',
    ],
  },
  {
    name: 'Sunday Beef Stew',
    cookSeconds: 90 * 60,
    ingredients: [
      'Beef chunks',
      'Potatoes',
      'Carrots',
      'Yellow onion',
      'Celery',
      'Tomato paste',
      'Red wine',
      'Bay leaf',
    ],
  },
  {
    name: 'Golden Veggie Curry',
    cookSeconds: 25 * 60,
    ingredients: [
      'Chickpeas',
      'Sweet potato',
      'Cauliflower',
      'Coconut milk',
      'Baby spinach',
      'Ginger',
      'Garlic',
    ],
  },
];

/** Parse a human cook-time string into seconds. Accepts "20", "20 min", "1.5h", "90s", "1:30", "1:20:00". */
export function parseCookTime(input: string): number | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;

  const colon = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (colon) {
    const a = +colon[1];
    const b = +colon[2];
    const c = colon[3] !== undefined ? +colon[3] : null;
    const secs = c === null ? a * 60 + b : a * 3600 + b * 60 + c;
    return secs > 0 ? secs : null;
  }

  const m = s.match(
    /^([\d.]+)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)?\.?$/
  );
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!isFinite(n) || n <= 0) return null;
  const unit = m[2] ?? 'min';
  const mult = unit.startsWith('h') ? 3600 : unit.startsWith('s') ? 1 : 60;
  const secs = Math.round(n * mult);
  return secs > 0 ? secs : null;
}

/** One ingredient per line; leading quantities/units are stripped for readability. */
export function parseIngredients(text: string): string[] {
  return text
    .split('\n')
    .map((line) =>
      line
        .replace(
          /^\s*[\d/.,]+\s*(cups?|tbsps?|tsps?|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|g|kg|ml|l|cloves?|cans?|slices?|pieces?|sprigs?|stalks?|heads?)?\.?\s+/i,
          ''
        )
        .trim()
    )
    .filter((s) => s.length > 0)
    .slice(0, MAX_INGREDIENTS + 1);
}

export function formatTime(totalSeconds: number): string {
  const t = Math.max(0, Math.ceil(totalSeconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function describeDuration(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds} seconds`;
  if (totalSeconds < 3600) {
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    if (s > 0) return `${m}m ${s}s`;
    return `${m} minute${m === 1 ? '' : 's'}`;
  }
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.round((totalSeconds % 3600) / 60);
  return m > 0 ? `${h}h ${m}m` : `${h} hour${h === 1 ? '' : 's'}`;
}
