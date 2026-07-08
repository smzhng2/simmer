import * as THREE from 'three';
import { POT_CENTER, POT_RADIUS, BROTH_Y, POT_RIM_Y } from './kitchen';

function makePuffTexture(): THREE.Texture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,252,246,0.85)');
  grad.addColorStop(0.55, 'rgba(255,250,242,0.32)');
  grad.addColorStop(1, 'rgba(255,250,242,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface Steam {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  baseX: number;
  baseZ: number;
}

interface Droplet {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface Ripple {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface Bubble {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  life: number;
  maxLife: number;
}

export class Effects {
  /** puffs per second; set continuously by the ambient driver */
  steamRate = 0;
  /** bubbles per second on the broth surface (visible when the lid is off) */
  bubbleRate = 0;
  /** where steam should originate: open broth surface, or the lid's rim seam */
  steamOrigin: 'broth' | 'lid' = 'broth';
  /** 0..1 — escalation makes steam rise faster and read more urgent */
  steamEnergy = 0;

  private steams: Steam[] = [];
  private droplets: Droplet[] = [];
  private ripples: Ripple[] = [];
  private bubbles: Bubble[] = [];
  private steamAcc = 0;
  private bubbleAcc = 0;
  private puffTex = makePuffTexture();
  private dropletMat = new THREE.MeshStandardMaterial({ color: '#e3c084', roughness: 0.3 });
  private bubbleMat = new THREE.MeshStandardMaterial({ color: '#f0d9a8', roughness: 0.25 });

  constructor(private scene: THREE.Scene) {}

  setBrothColor(c: THREE.Color): void {
    this.dropletMat.color.copy(c);
    this.bubbleMat.color.copy(c).lerp(new THREE.Color('#ffffff'), 0.35);
  }

  // ---- spawners ----

  private spawnSteam(burst = false): void {
    const angle = Math.random() * Math.PI * 2;
    let x: number, y: number, z: number, outward: number;
    if (this.steamOrigin === 'lid') {
      // wisps escaping around the lid seam
      const r = POT_RADIUS * 0.98;
      x = POT_CENTER.x + Math.cos(angle) * r;
      z = Math.sin(angle) * r * 0.9;
      y = POT_RIM_Y + 0.05;
      outward = 0.14;
    } else {
      const r = Math.sqrt(Math.random()) * POT_RADIUS * 0.6;
      x = POT_CENTER.x + Math.cos(angle) * r;
      z = Math.sin(angle) * r;
      y = BROTH_Y + 0.05;
      outward = 0.03;
    }
    const mat = new THREE.SpriteMaterial({
      map: this.puffTex,
      // slightly cool tint so steam reads against the warm cream wall
      color: '#dfe7ec',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    const size = (burst ? 0.6 : 0.42) + Math.random() * 0.3;
    sprite.scale.setScalar(size);
    this.scene.add(sprite);
    const speed = (burst ? 1.5 : 0.55 + this.steamEnergy * 0.95) * (0.85 + Math.random() * 0.3);
    this.steams.push({
      sprite,
      vel: new THREE.Vector3(Math.cos(angle) * outward, speed, Math.sin(angle) * outward * 0.6),
      life: 0,
      // faster (escalated) steam lives shorter so the plume stays a coherent
      // column over the pot instead of wandering blobs across the wall
      maxLife: burst
        ? 1.6 + Math.random() * 0.6
        : 2.3 - this.steamEnergy * 0.7 + Math.random() * (1.2 - this.steamEnergy * 0.5),
      size,
      swayAmp: 0.1 + Math.random() * 0.14,
      swayFreq: 1.2 + Math.random() * 1.2,
      swayPhase: Math.random() * Math.PI * 2,
      baseX: x,
      baseZ: z,
    });
  }

  /** A burst of steam: big cloud for the lid pop, small "psst" for rattles. */
  steamBurst(count: number, origin: 'broth' | 'lid' = 'broth'): void {
    const prevOrigin = this.steamOrigin;
    this.steamOrigin = origin;
    for (let i = 0; i < count; i++) this.spawnSteam(true);
    this.steamOrigin = prevOrigin;
  }

  splash(x: number, z: number, color: THREE.Color, strength = 1): void {
    this.dropletMat.color.copy(color);
    const n = Math.round(7 + strength * 6);
    for (let i = 0; i < n; i++) {
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035 + Math.random() * 0.03, 0), this.dropletMat);
      mesh.position.set(x, BROTH_Y + 0.02, z);
      const a = Math.random() * Math.PI * 2;
      const v = 0.8 + Math.random() * 1.3 * strength;
      this.droplets.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(a) * v * 0.55, 1.6 + Math.random() * 1.7 * strength, Math.sin(a) * v * 0.55),
        life: 0,
      });
      this.scene.add(mesh);
    }
  }

  ripple(x: number, z: number, maxScale = 1, color = '#fff6e0'): void {
    const geo = new THREE.RingGeometry(0.14, 0.2, 40);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, BROTH_Y + 0.012, z);
    this.scene.add(mesh);
    this.ripples.push({ mesh, life: 0, maxLife: 0.7, maxScale });
  }

  private spawnBubble(): void {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * POT_RADIUS * 0.72;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), this.bubbleMat);
    mesh.position.set(POT_CENTER.x + Math.cos(angle) * r, BROTH_Y + 0.01, Math.sin(angle) * r);
    mesh.scale.setScalar(0.01);
    this.scene.add(mesh);
    this.bubbles.push({ mesh, life: 0, maxLife: 0.5 + Math.random() * 0.5 });
  }

  // ---- per-frame ----

  update(dt: number): void {
    // accumulate spawns from rates
    this.steamAcc += this.steamRate * dt;
    while (this.steamAcc >= 1) {
      this.steamAcc -= 1;
      if (this.steams.length < 70) this.spawnSteam();
    }
    this.bubbleAcc += this.bubbleRate * dt;
    while (this.bubbleAcc >= 1) {
      this.bubbleAcc -= 1;
      if (this.bubbles.length < 18) this.spawnBubble();
    }

    // steam
    for (let i = this.steams.length - 1; i >= 0; i--) {
      const s = this.steams[i];
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        this.scene.remove(s.sprite);
        s.sprite.material.dispose();
        this.steams.splice(i, 1);
        continue;
      }
      s.baseX += s.vel.x * dt;
      s.baseZ += s.vel.z * dt;
      const y = s.sprite.position.y + s.vel.y * dt;
      const sway = Math.sin(s.life * s.swayFreq + s.swayPhase) * s.swayAmp * t;
      s.sprite.position.set(s.baseX + sway, y, s.baseZ);
      const grow = 1 + t * 2.4;
      s.sprite.scale.setScalar(s.size * grow);
      // ease in, ease out
      const fade = Math.min(1, t * 4) * (1 - t) * (1 - t);
      s.sprite.material.opacity = fade * 0.58;
    }

    // droplets
    for (let i = this.droplets.length - 1; i >= 0; i--) {
      const d = this.droplets[i];
      d.life += dt;
      d.vel.y -= 14 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      const dead = d.life > 0.9 || (d.mesh.position.y < BROTH_Y - 0.05 && d.vel.y < 0);
      if (dead) {
        this.scene.remove(d.mesh);
        d.mesh.geometry.dispose();
        this.droplets.splice(i, 1);
      }
    }

    // ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.life += dt;
      const t = r.life / r.maxLife;
      if (t >= 1) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.mesh.material.dispose();
        this.ripples.splice(i, 1);
        continue;
      }
      const s = 0.3 + t * r.maxScale * 4;
      r.mesh.scale.setScalar(s);
      r.mesh.material.opacity = 0.75 * (1 - t) * (1 - t);
    }

    // bubbles
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.life += dt;
      const t = b.life / b.maxLife;
      if (t >= 1) {
        this.ripple(b.mesh.position.x, b.mesh.position.z, 0.16, '#fff0cc');
        this.scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        this.bubbles.splice(i, 1);
        continue;
      }
      b.mesh.scale.setScalar(Math.sin(t * Math.PI * 0.5) * 1.0 + 0.01);
    }
  }
}
