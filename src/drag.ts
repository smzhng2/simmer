import * as THREE from 'three';
import { Kitchen, POT_CENTER, POT_RADIUS, BROTH_Y } from './kitchen';
import { Effects } from './effects';
import { audio } from './audio';

const LIFT_Y = 2.05;
const GRAVITY = -22;

type ItemState = 'home' | 'drag' | 'fall' | 'sink' | 'return' | 'inpot';

export interface DragItemInit {
  name: string;
  index: number;
  mesh: THREE.Group; // base-rotated ingredient mesh
  home: THREE.Vector3;
  mass: number; // ~0.45..1.2, from ShapeSpec.size
  color: THREE.Color;
}

interface DragItem extends DragItemInit {
  root: THREE.Group; // wrapper: position + tilt live here
  state: ItemState;
  vel: THREE.Vector3;
  spawnDelay: number;
  scale: number;
  targetScale: number;
  squash: number;
  squashVel: number;
  sinkT: number;
  returnT: number;
  returnDur: number;
  returnFrom: THREE.Vector3;
}

export class DragController {
  enabled = false;
  onDrop: ((item: DragItemInit) => void) | null = null;

  private items: DragItem[] = [];
  private active: DragItem | null = null;
  private hovered: DragItem | null = null;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -LIFT_Y);
  private grabOffset = new THREE.Vector3();
  private target = new THREE.Vector3();
  private shadowBlob: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private canvas: HTMLCanvasElement;

  constructor(private kitchen: Kitchen, private effects: Effects) {
    this.canvas = kitchen.renderer.domElement;

    this.shadowBlob = new THREE.Mesh(
      new THREE.CircleGeometry(0.34, 24),
      new THREE.MeshBasicMaterial({ color: '#3a2417', transparent: true, opacity: 0, depthWrite: false })
    );
    this.shadowBlob.rotation.x = -Math.PI / 2;
    this.shadowBlob.position.y = 0.005;
    kitchen.scene.add(this.shadowBlob);

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
  }

  /** Populate the board. Items already dropped (restored sessions) are skipped. */
  setIngredients(inits: DragItemInit[], alreadyDropped: Set<number>): void {
    this.clear();
    let spawnIdx = 0;
    for (const init of inits) {
      if (alreadyDropped.has(init.index)) continue;
      const root = new THREE.Group();
      root.position.copy(init.home);
      root.scale.setScalar(0.0001);
      root.add(init.mesh);
      // generous invisible grab target so small items are easy to pick up
      const proxy = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 8, 6),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      proxy.position.y = 0.25;
      root.add(proxy);
      this.kitchen.scene.add(root);
      this.items.push({
        spawnDelay: 0.1 + spawnIdx++ * 0.07,
        ...init,
        root,
        state: 'home',
        vel: new THREE.Vector3(),
        scale: 0.0001,
        targetScale: 1,
        squash: 0,
        squashVel: 0,
        sinkT: 0,
        returnT: 0,
        returnDur: 0.55,
        returnFrom: new THREE.Vector3(),
      });
    }
  }

  /** Dev-only introspection for automated interaction tests. */
  snapshot(): Array<{ name: string; index: number; state: ItemState; position: THREE.Vector3 }> {
    return this.items.map((i) => ({
      name: i.name,
      index: i.index,
      state: i.state,
      position: i.root.position.clone(),
    }));
  }

  clear(): void {
    for (const it of this.items) this.kitchen.scene.remove(it.root);
    this.items = [];
    this.active = null;
    this.hovered = null;
  }

  remainingCount(): number {
    return this.items.filter((i) => i.state !== 'inpot').length;
  }

  private updatePointer(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickItem(): DragItem | null {
    this.raycaster.setFromCamera(this.pointer, this.kitchen.camera);
    const pickable = this.items.filter((i) => i.state === 'home' || i.state === 'return');
    const meshes: THREE.Object3D[] = pickable.map((i) => i.root);
    const hits = this.raycaster.intersectObjects(meshes, true);
    if (hits.length === 0) return null;
    let obj: THREE.Object3D | null = hits[0].object;
    while (obj) {
      const found = pickable.find((i) => i.root === obj);
      if (found) return found;
      obj = obj.parent;
    }
    return null;
  }

  private onPointerDown = (e: PointerEvent): void => {
    audio.unlock();
    if (!this.enabled || this.active) return;
    this.updatePointer(e);
    const item = this.pickItem();
    if (!item) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.active = item;
    item.state = 'drag';
    item.targetScale = 1.07;
    // aim the spring at where the pointer ray meets the lift plane, offset so
    // the item doesn't teleport to be centered under the finger
    this.raycaster.setFromCamera(this.pointer, this.kitchen.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.dragPlane, hit)) {
      this.grabOffset.set(hit.x - item.root.position.x, 0, hit.z - item.root.position.z);
      this.grabOffset.clampLength(0, 0.35);
      this.target.set(hit.x - this.grabOffset.x, LIFT_Y, hit.z - this.grabOffset.z);
    } else {
      this.target.copy(item.root.position).setY(LIFT_Y);
    }
    audio.pick();
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.updatePointer(e);
    if (this.active) {
      this.raycaster.setFromCamera(this.pointer, this.kitchen.camera);
      const hit = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.dragPlane, hit)) {
        this.target.set(
          THREE.MathUtils.clamp(hit.x - this.grabOffset.x, -4.6, 4.9),
          LIFT_Y,
          THREE.MathUtils.clamp(hit.z - this.grabOffset.z, -2.3, 2.7)
        );
      }
    } else if (this.enabled) {
      const item = this.pickItem();
      if (item !== this.hovered) {
        if (this.hovered) this.hovered.targetScale = 1;
        this.hovered = item;
        if (item) item.targetScale = 1.05;
        this.canvas.style.cursor = item ? 'grab' : 'default';
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.active) return;
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* not captured */
    }
    const item = this.active;
    this.active = null;
    this.kitchen.highlightTarget = 0;
    if (this.isOverPot(item)) {
      item.state = 'fall';
      item.vel.y = Math.min(item.vel.y, -0.5);
      // funnel toward the pot mouth so it can't clip through the rim
      item.vel.x = (POT_CENTER.x - item.root.position.x) * 1.2;
      item.vel.z = (0 - item.root.position.z) * 1.2;
    } else {
      this.beginReturn(item);
    }
  };

  private isOverPot(item: DragItem): boolean {
    const dx = item.root.position.x - POT_CENTER.x;
    const dz = item.root.position.z - 0;
    return Math.hypot(dx, dz) < POT_RADIUS * 0.95;
  }

  private beginReturn(item: DragItem): void {
    item.state = 'return';
    item.returnT = 0;
    item.returnFrom.copy(item.root.position);
    const dist = item.returnFrom.distanceTo(item.home);
    item.returnDur = THREE.MathUtils.clamp(0.32 + dist * 0.09, 0.38, 0.62);
    item.targetScale = 1;
    this.canvas.style.cursor = 'default';
  }

  update(dt: number): void {
    let anyOverPot = false;

    for (const item of this.items) {
      // staggered pop-in when the board is first populated
      if (item.spawnDelay > 0) {
        item.spawnDelay -= dt;
        if (item.spawnDelay <= 0) item.squashVel = -2.2;
        continue;
      }

      switch (item.state) {
        case 'drag': {
          // spring follow — heavier items lag more (that lag is the "weight")
          const k = 150 / (0.55 + 0.5 * item.mass);
          const damp = 2 * Math.sqrt(k) * 0.7; // underdamped: a lively ~5% overshoot
          const acc = new THREE.Vector3()
            .subVectors(this.target, item.root.position)
            .multiplyScalar(k)
            .addScaledVector(item.vel, -damp);
          item.vel.addScaledVector(acc, dt);
          item.root.position.addScaledVector(item.vel, dt);

          // velocity tilt: the item leans away from the direction it's pulled
          const tiltZ = THREE.MathUtils.clamp(-item.vel.x * 0.055, -0.5, 0.5);
          const tiltX = THREE.MathUtils.clamp(item.vel.z * 0.055, -0.5, 0.5);
          item.root.rotation.z += (tiltZ - item.root.rotation.z) * Math.min(1, dt * 14);
          item.root.rotation.x += (tiltX - item.root.rotation.x) * Math.min(1, dt * 14);

          const over = this.isOverPot(item);
          if (over) anyOverPot = true;

          // contact shadow tracks under the held item
          this.shadowBlob.position.x = item.root.position.x;
          this.shadowBlob.position.z = item.root.position.z;
          this.shadowBlob.position.y = over ? BROTH_Y + 0.015 : 0.145;
          this.shadowBlob.material.opacity = 0.16;
          this.shadowBlob.scale.setScalar(0.8 + item.mass * 0.3);
          break;
        }

        case 'fall': {
          item.vel.y += GRAVITY * dt;
          item.root.position.addScaledVector(item.vel, dt);
          item.root.rotation.z *= Math.pow(0.01, dt);
          item.root.rotation.x *= Math.pow(0.01, dt);
          this.shadowBlob.material.opacity = Math.max(0, this.shadowBlob.material.opacity - dt * 2);
          if (item.root.position.y <= BROTH_Y + 0.1) {
            // splash!
            const x = THREE.MathUtils.clamp(item.root.position.x, POT_CENTER.x - 0.7, POT_CENTER.x + 0.7);
            const z = THREE.MathUtils.clamp(item.root.position.z, -0.7, 0.7);
            item.root.position.x = x;
            item.root.position.z = z;
            const brothColor = (this.kitchen.broth.material as THREE.MeshStandardMaterial).color;
            this.effects.splash(x, z, brothColor.clone().lerp(item.color, 0.4), 0.6 + item.mass * 0.5);
            this.effects.ripple(x, z, 0.7 + item.mass * 0.35);
            audio.plop(item.mass);
            this.kitchen.bouncePot(0.5 + item.mass * 0.4);
            item.state = 'sink';
            item.sinkT = 0;
          }
          break;
        }

        case 'sink': {
          // bob: dip under, buoy up, then slip below the surface
          item.sinkT += dt;
          const t = item.sinkT;
          const dip = -0.22 * Math.exp(-t * 3.2) * Math.cos(t * 9);
          const sink = -0.65 * Math.max(0, t - 0.55);
          item.root.position.y = BROTH_Y + dip + sink - 0.05;
          item.root.rotation.z += dt * 0.8;
          const s = Math.max(0.6, 1 - Math.max(0, t - 0.55) * 0.8);
          item.root.scale.setScalar(s * item.scale);
          if (t > 1.15) {
            item.state = 'inpot';
            this.kitchen.scene.remove(item.root);
            this.onDrop?.(item);
          }
          break;
        }

        case 'return': {
          // ballistic arc back to its slot
          item.returnT += dt;
          const t = Math.min(1, item.returnT / item.returnDur);
          const p = item.root.position;
          p.lerpVectors(item.returnFrom, item.home, t);
          p.y = THREE.MathUtils.lerp(item.returnFrom.y, item.home.y, t * t) + Math.sin(t * Math.PI) * 0.25;
          item.root.rotation.z *= Math.pow(0.006, dt);
          item.root.rotation.x *= Math.pow(0.006, dt);
          this.shadowBlob.position.x = p.x;
          this.shadowBlob.position.z = p.z;
          this.shadowBlob.position.y = 0.145;
          this.shadowBlob.material.opacity = 0.12 * (1 - t);
          if (t >= 1) {
            p.copy(item.home);
            item.state = 'home';
            item.vel.set(0, 0, 0);
            item.squashVel = -3.2; // landing squash
            audio.thud();
          }
          break;
        }

        case 'home': {
          item.root.rotation.z *= Math.pow(0.001, dt);
          item.root.rotation.x *= Math.pow(0.001, dt);
          break;
        }

        case 'inpot':
          break;
      }

      // squash-and-stretch spring (used on landings)
      const k = 120;
      const d = 11;
      item.squashVel += (-k * item.squash - d * item.squashVel) * dt;
      item.squash += item.squashVel * dt;

      // hover/drag scale ease
      item.scale += (item.targetScale - item.scale) * Math.min(1, dt * 12);
      if (item.state !== 'sink') {
        item.root.scale.set(
          Math.max(0.0001, item.scale * (1 - item.squash * 0.5)),
          Math.max(0.0001, item.scale * (1 + item.squash)),
          Math.max(0.0001, item.scale * (1 - item.squash * 0.5))
        );
      }
    }

    this.kitchen.highlightTarget = anyOverPot ? 1 : 0;
    if (!this.active && this.items.every((i) => i.state !== 'fall' && i.state !== 'return')) {
      this.shadowBlob.material.opacity = Math.max(0, this.shadowBlob.material.opacity - dt * 3);
    }
  }
}
