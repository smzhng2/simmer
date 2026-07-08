import * as THREE from 'three';

/**
 * Ingredient appearance is derived entirely from data: a keyword table maps
 * food words to a generic form archetype + palette, and anything unrecognized
 * gets a deterministic procedural look from a hash of its name. No behavior
 * anywhere branches on a specific food.
 */

export type Form =
  | 'sphere'
  | 'ovoid'
  | 'bulb'
  | 'taper'
  | 'capsule'
  | 'blob'
  | 'chunk'
  | 'cap'
  | 'leaf'
  | 'nest'
  | 'drop';

export interface ShapeSpec {
  form: Form;
  color: string;
  accent?: string;
  size: number; // relative footprint, ~0.45..1.2. Also used as drag "mass".
}

type TableEntry = { key: string; spec: ShapeSpec };

const T = (key: string, form: Form, color: string, size: number, accent?: string): TableEntry => ({
  key,
  spec: { form, color, size, accent },
});

// Longest matching keyword wins, so "sweet potato" beats "potato",
// "green onion" beats "onion".
const TABLE: TableEntry[] = [
  T('green onion', 'taper', '#7fb069', 0.75, '#eef4da'),
  T('spring onion', 'taper', '#7fb069', 0.75, '#eef4da'),
  T('scallion', 'taper', '#7fb069', 0.75, '#eef4da'),
  T('sweet potato', 'blob', '#c05f2d', 1.1),
  T('noodle', 'nest', '#f0d489', 1.1),
  T('pasta', 'nest', '#f0d489', 1.1),
  T('spaghetti', 'nest', '#f0d489', 1.1),
  T('ramen', 'nest', '#f0d489', 1.1),
  T('udon', 'nest', '#f3e6c4', 1.1),
  T('egg', 'ovoid', '#f6efe0', 0.75),
  T('onion', 'bulb', '#e2b184', 0.95, '#c99a66'),
  T('shallot', 'bulb', '#c98e7a', 0.7, '#a9705e'),
  T('garlic', 'bulb', '#efe7d8', 0.55, '#d8ccb4'),
  T('mushroom', 'cap', '#b99772', 0.85, '#e8dcc8'),
  T('bok choy', 'leaf', '#88b86a', 0.95, '#e9f0da'),
  T('spinach', 'leaf', '#4f7d43', 0.8),
  T('kale', 'leaf', '#3f6b3e', 0.9),
  T('chard', 'leaf', '#4a7a44', 0.9),
  T('cabbage', 'sphere', '#b6cf8e', 1.05),
  T('lettuce', 'leaf', '#9cc26f', 0.95),
  T('nori', 'leaf', '#31473a', 0.8),
  T('seaweed', 'leaf', '#31473a', 0.8),
  T('bay', 'leaf', '#5d7a50', 0.55),
  T('basil', 'leaf', '#4e8a4a', 0.65),
  T('cilantro', 'leaf', '#5f9c50', 0.65),
  T('parsley', 'leaf', '#57944c', 0.65),
  T('thyme', 'leaf', '#6b8a58', 0.55),
  T('rosemary', 'leaf', '#5c7a55', 0.55),
  T('herb', 'leaf', '#57944c', 0.65),
  T('carrot', 'taper', '#e5772e', 0.95, '#7fae57'),
  T('parsnip', 'taper', '#e8ddc0', 0.95, '#a4b878'),
  T('celery', 'taper', '#a9c777', 0.85, '#cbe0a2'),
  T('chili', 'taper', '#cf3f2c', 0.6, '#5e8c48'),
  T('jalape', 'taper', '#4c8a3c', 0.6, '#5e8c48'),
  T('pepper', 'taper', '#d94f35', 0.85, '#5e8c48'),
  T('tomato', 'sphere', '#d8452f', 0.9, '#6a934f'),
  T('potato', 'blob', '#cfa76b', 1.0),
  T('beef', 'chunk', '#9c4b38', 1.05),
  T('steak', 'chunk', '#9c4b38', 1.05),
  T('lamb', 'chunk', '#a35544', 1.0),
  T('pork', 'chunk', '#d29a8a', 1.0),
  T('bacon', 'chunk', '#c26a52', 0.75),
  T('sausage', 'capsule', '#a85a40', 0.85),
  T('chicken', 'chunk', '#e8cfae', 1.0),
  T('turkey', 'chunk', '#e3c5a2', 1.0),
  T('fish', 'chunk', '#e8c3b0', 0.9),
  T('salmon', 'chunk', '#e88e6d', 0.9),
  T('cod', 'chunk', '#f0e6d4', 0.9),
  T('tuna', 'chunk', '#d87f6e', 0.9),
  T('shrimp', 'capsule', '#e8907a', 0.6),
  T('prawn', 'capsule', '#e8907a', 0.6),
  T('tofu', 'chunk', '#f2ecdc', 0.9),
  T('chickpea', 'sphere', '#ddb877', 0.6),
  T('lentil', 'sphere', '#b06a3a', 0.55),
  T('bean', 'capsule', '#b46a4f', 0.55),
  T('pea', 'sphere', '#79a94e', 0.5),
  T('corn', 'capsule', '#efc94c', 0.8),
  T('rice', 'blob', '#f1ead9', 0.8),
  T('ginger', 'blob', '#c8a35e', 0.6),
  T('turmeric', 'blob', '#d99a2b', 0.5),
  T('cauliflower', 'cap', '#eee6d4', 1.05, '#cfd8b0'),
  T('broccoli', 'cap', '#57804a', 0.95, '#8fae6a'),
  T('zucchini', 'capsule', '#5e8a3f', 0.9),
  T('cucumber', 'capsule', '#5e8a3f', 0.9),
  T('eggplant', 'ovoid', '#5b3a5e', 1.0, '#6f8a4f'),
  T('squash', 'bulb', '#e0a33e', 1.05),
  T('pumpkin', 'bulb', '#dd8434', 1.1),
  T('leek', 'taper', '#b9d18a', 0.9, '#e9f0d5'),
  T('radish', 'sphere', '#d85a72', 0.55, '#9cc26f'),
  T('beet', 'sphere', '#8a2f4a', 0.8),
  T('lemon', 'ovoid', '#f2d13e', 0.65),
  T('lime', 'ovoid', '#8fbb4a', 0.6),
  T('apple', 'sphere', '#d34f3e', 0.85),
  T('butter', 'chunk', '#f6dd90', 0.6),
  T('cheese', 'chunk', '#f1c34f', 0.75),
  T('milk', 'drop', '#f6f0e2', 0.8),
  T('cream', 'drop', '#f6ecd6', 0.8),
  T('coconut', 'drop', '#f4ecdb', 0.85),
  T('yogurt', 'drop', '#f5efe0', 0.75),
  T('wine', 'drop', '#7c2f42', 0.8),
  T('stock', 'drop', '#d8a95c', 0.85),
  T('broth', 'drop', '#d8a95c', 0.85),
  T('dashi', 'drop', '#d8b06a', 0.85),
  T('water', 'drop', '#bcd3da', 0.8),
  T('oil', 'drop', '#d9932e', 0.7),
  T('sauce', 'drop', '#a5402e', 0.75),
  T('paste', 'drop', '#b03a28', 0.6),
  T('vinegar', 'drop', '#c8b17a', 0.65),
  T('miso', 'drop', '#c69a4e', 0.65),
  T('soy', 'drop', '#54382a', 0.65),
  T('honey', 'drop', '#e0a83a', 0.6),
  T('salt', 'sphere', '#f3efe6', 0.45),
  T('sugar', 'sphere', '#f6f1e8', 0.45),
  T('spice', 'sphere', '#c07a35', 0.45),
  T('cumin', 'sphere', '#a97b3d', 0.45),
  T('paprika', 'sphere', '#c44e2a', 0.45),
  T('curry', 'sphere', '#cf9a2e', 0.5),
];

function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FALLBACK_FORMS: Form[] = ['sphere', 'blob', 'chunk', 'capsule', 'ovoid', 'leaf'];

export function specForName(name: string): ShapeSpec {
  const lower = name.toLowerCase();
  let best: TableEntry | null = null;
  for (const entry of TABLE) {
    if (lower.includes(entry.key)) {
      if (!best || entry.key.length > best.key.length) best = entry;
    }
  }
  if (best) return { ...best.spec };

  // Deterministic procedural fallback: warm food-ish hue from the name hash.
  const h = hashString(lower);
  const rand = mulberry32(h);
  const form = FALLBACK_FORMS[h % FALLBACK_FORMS.length];
  const hue = (15 + (h % 130)) / 360; // reds through greens; no neon blues
  const color = new THREE.Color().setHSL(hue, 0.5 + rand() * 0.15, 0.5 + rand() * 0.12);
  return { form, color: `#${color.getHexString()}`, size: 0.65 + rand() * 0.45 };
}

function foodMaterial(color: string, rough = 0.62): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true });
}

/** Crack-free organic displacement: same position always displaces the same way. */
function displace(geo: THREE.BufferGeometry, seed: number, amount: number, freq: number): void {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n =
      Math.sin(v.x * freq + seed) +
      Math.sin(v.y * (freq * 0.87) + seed * 1.7) +
      Math.sin(v.z * (freq * 1.13) + seed * 2.3);
    const f = 1 + (n / 3) * amount;
    pos.setXYZ(i, v.x * f, v.y * f, v.z * f);
  }
  pos.needsUpdate = true;
}

/**
 * Build a low-poly mesh for a spec. The returned group sits with its base at
 * y=0 and fits roughly in a unit footprint before `size` scaling.
 */
export function buildIngredientMesh(name: string, spec: ShapeSpec): THREE.Group {
  const g = new THREE.Group();
  const seed = hashString(name.toLowerCase());
  const rand = mulberry32(seed);
  const mat = foodMaterial(spec.color, spec.form === 'drop' ? 0.25 : 0.62);
  const accentMat = spec.accent ? foodMaterial(spec.accent) : mat;

  const add = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, rot?: THREE.Euler) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.y = y;
    if (rot) mesh.rotation.copy(rot);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };

  switch (spec.form) {
    case 'sphere': {
      const geo = new THREE.IcosahedronGeometry(0.5, 1);
      const squash = 0.88 + rand() * 0.1;
      const mesh = add(geo, mat, 0.5 * squash);
      mesh.scale.set(1, squash, 1);
      break;
    }
    case 'ovoid': {
      const geo = new THREE.IcosahedronGeometry(0.4, 1);
      const mesh = add(geo, mat, 0.53);
      mesh.scale.set(1, 1.38, 1);
      mesh.rotation.z = 0.12;
      break;
    }
    case 'bulb': {
      const geo = new THREE.IcosahedronGeometry(0.48, 1);
      const mesh = add(geo, mat, 0.5);
      mesh.scale.set(1, 1.06, 1);
      add(new THREE.ConeGeometry(0.11, 0.26, 6), accentMat, 1.05);
      break;
    }
    case 'taper': {
      // Lies on its side, fat end toward one side, with a little frond.
      const geo = new THREE.CylinderGeometry(0.05, 0.17, 1.05, 8);
      const tilt = new THREE.Euler(0, 0, Math.PI / 2 - 0.06);
      add(geo, mat, 0.17, tilt);
      const frond = new THREE.ConeGeometry(0.09, 0.3, 6);
      const fm = add(frond, accentMat, 0.19);
      fm.position.x = 0.62;
      fm.rotation.z = -Math.PI / 2 + 0.25;
      break;
    }
    case 'capsule': {
      const geo = new THREE.CapsuleGeometry(0.18, 0.55, 3, 8);
      add(geo, mat, 0.18, new THREE.Euler(0, 0, Math.PI / 2));
      break;
    }
    case 'blob': {
      const geo = new THREE.IcosahedronGeometry(0.48, 1);
      displace(geo, seed % 100, 0.28, 6.5);
      const mesh = add(geo, mat, 0.42);
      mesh.scale.set(1.08, 0.82, 0.95);
      break;
    }
    case 'chunk': {
      const geo = new THREE.BoxGeometry(0.68, 0.46, 0.58, 2, 2, 2);
      displace(geo, seed % 100, 0.14, 4.0);
      add(geo, mat, 0.26, new THREE.Euler(0, rand() * 0.8, 0.06));
      break;
    }
    case 'cap': {
      const dome = new THREE.SphereGeometry(0.46, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
      const domeMesh = add(dome, mat, 0.3);
      domeMesh.scale.set(1, 0.78, 1);
      add(new THREE.CylinderGeometry(0.13, 0.17, 0.34, 8), accentMat, 0.17);
      break;
    }
    case 'leaf': {
      const geo = new THREE.IcosahedronGeometry(0.5, 1);
      const mesh = add(geo, mat, 0.09);
      mesh.scale.set(1.15, 0.13, 0.72);
      mesh.rotation.y = rand() * Math.PI;
      if (spec.size < 0.7) {
        // Small herbs read better as a couple of crossed leaves.
        const geo2 = new THREE.IcosahedronGeometry(0.42, 1);
        const mesh2 = add(geo2, mat, 0.12);
        mesh2.scale.set(1.1, 0.12, 0.6);
        mesh2.rotation.y = rand() * Math.PI + 0.9;
      }
      break;
    }
    case 'nest': {
      const geo = new THREE.TorusKnotGeometry(0.34, 0.13, 56, 8, 2, 3);
      const mesh = add(geo, mat, 0.24, new THREE.Euler(Math.PI / 2, 0, 0));
      mesh.scale.set(1, 1, 0.55);
      break;
    }
    case 'drop': {
      const body = new THREE.IcosahedronGeometry(0.4, 1);
      add(body, mat, 0.4);
      add(new THREE.ConeGeometry(0.26, 0.42, 8), mat, 0.76);
      break;
    }
  }

  // Organic resting rotation so a board of items doesn't look stamped out.
  g.rotation.y = rand() * Math.PI * 2;
  return g;
}
