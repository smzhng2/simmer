import * as THREE from 'three';
import { audio } from './audio';

export const POT_CENTER = new THREE.Vector3(1.5, 0, 0);
export const POT_RADIUS = 1.15;
export const STOVE_TOP = 0.3;
export const POT_RIM_Y = STOVE_TOP + 1.0; // 1.3
export const BROTH_Y = POT_RIM_Y - 0.28; // 1.02
export const BOARD_TOP = 0.13;

interface LidPose {
  pos: THREE.Vector3;
  rotZ: number;
}

const LID_ON_POT: LidPose = { pos: new THREE.Vector3(POT_CENTER.x, POT_RIM_Y, 0), rotZ: 0 };
const LID_ON_COUNTER: LidPose = { pos: new THREE.Vector3(3.6, 0, 2.0), rotZ: 0.0 };

type LidMode = 'counter' | 'pot' | 'tween' | 'pop' | 'popped';

export class Kitchen {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly potGroup: THREE.Group;
  readonly broth: THREE.Mesh<THREE.CircleGeometry, THREE.MeshStandardMaterial>;
  readonly boardGroup: THREE.Group;

  private rimMat: THREE.MeshStandardMaterial;
  private lidGroup: THREE.Group;
  private lidMode: LidMode = 'counter';
  private lidTween: { from: LidPose; to: LidPose; t: number; dur: number; arc: number } | null =
    null;
  private lidVel = new THREE.Vector3();
  private lidAngVel = 0;
  private lidBounces = 0;
  private lidJiggleY = 0;
  private lidJiggleRot = 0;
  private onLidDone: (() => void) | null = null;

  private keyLight: THREE.DirectionalLight;
  private flameLight: THREE.PointLight;
  private burnerGlowMat: THREE.MeshStandardMaterial;
  private flameLevel = 0;
  private flameTarget = 0;
  private flashEnergy = 0;
  private highlight = 0;
  highlightTarget = 0;
  private squash = 0;
  private squashVel = 0;
  private time = 0;

  readonly brothBaseColor = new THREE.Color('#e3c084');

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#f2dfc2');
    this.scene.fog = new THREE.Fog('#f2dfc2', 16, 30);

    this.camera = new THREE.PerspectiveCamera(37, 1, 0.1, 60);
    this.camera.position.set(0.1, 5.3, 9.9);
    this.camera.lookAt(0.1, 0.45, 0);

    // ---- lights ----
    const hemi = new THREE.HemisphereLight('#ffeacb', '#8a6647', 0.85);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight('#fff1dd', 2.0);
    this.keyLight.position.set(-3.5, 7.5, 4.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.left = -7;
    this.keyLight.shadow.camera.right = 7;
    this.keyLight.shadow.camera.top = 7;
    this.keyLight.shadow.camera.bottom = -7;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 22;
    this.keyLight.shadow.bias = -0.0006;
    this.keyLight.shadow.radius = 5;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);
    this.keyLight.target.position.set(0.5, 0, 0);

    const fill = new THREE.DirectionalLight('#ffd9b0', 0.55);
    fill.position.set(6, 3.5, -2);
    this.scene.add(fill);

    this.flameLight = new THREE.PointLight('#ff8434', 0, 7, 1.6);
    this.flameLight.position.set(POT_CENTER.x, STOVE_TOP + 0.35, 1.0);
    this.scene.add(this.flameLight);

    // ---- room ----
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 16),
      new THREE.MeshStandardMaterial({ color: '#f2dfc2', roughness: 1 })
    );
    wall.position.set(0, 6, -5.2);
    wall.receiveShadow = true;
    this.scene.add(wall);

    const backsplash = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 2.6),
      new THREE.MeshStandardMaterial({ color: '#e3c49c', roughness: 0.95 })
    );
    backsplash.position.set(0, 1.3, -5.15);
    backsplash.receiveShadow = true;
    this.scene.add(backsplash);

    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(26, 1.5, 12),
      new THREE.MeshStandardMaterial({ color: '#b8875a', roughness: 0.85 })
    );
    counter.position.set(0, -0.75, 0.6);
    counter.receiveShadow = true;
    this.scene.add(counter);

    // ---- stove ----
    const stove = new THREE.Mesh(
      new THREE.BoxGeometry(3.9, STOVE_TOP, 3.2),
      new THREE.MeshStandardMaterial({ color: '#46403a', roughness: 0.6 })
    );
    stove.position.set(POT_CENTER.x, STOVE_TOP / 2, 0);
    stove.castShadow = true;
    stove.receiveShadow = true;
    this.scene.add(stove);

    const burner = new THREE.Mesh(
      new THREE.TorusGeometry(0.82, 0.055, 8, 40),
      new THREE.MeshStandardMaterial({ color: '#2b2724', roughness: 0.5 })
    );
    burner.rotation.x = -Math.PI / 2;
    burner.position.set(POT_CENTER.x, STOVE_TOP + 0.02, 0);
    this.scene.add(burner);

    this.burnerGlowMat = new THREE.MeshStandardMaterial({
      color: '#2b2724',
      emissive: '#ff7a2e',
      emissiveIntensity: 0,
      roughness: 0.6,
    });
    const burnerGlow = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.045, 8, 40), this.burnerGlowMat);
    burnerGlow.rotation.x = -Math.PI / 2;
    burnerGlow.position.set(POT_CENTER.x, STOVE_TOP + 0.02, 0);
    this.scene.add(burnerGlow);

    // ---- pot ----
    this.potGroup = new THREE.Group();
    this.potGroup.position.set(POT_CENTER.x, STOVE_TOP, 0);
    this.scene.add(this.potGroup);

    const potMat = new THREE.MeshStandardMaterial({
      color: '#c65f42',
      roughness: 0.38,
      side: THREE.DoubleSide,
    });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(POT_RADIUS, 1.02, 1.0, 48, 1, true), potMat);
    body.position.y = 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    this.potGroup.add(body);

    const bottom = new THREE.Mesh(
      new THREE.CircleGeometry(1.02, 48),
      new THREE.MeshStandardMaterial({ color: '#8a4630', roughness: 0.6 })
    );
    bottom.rotation.x = -Math.PI / 2;
    bottom.position.y = 0.02;
    this.potGroup.add(bottom);

    this.rimMat = new THREE.MeshStandardMaterial({
      color: '#d87a58',
      roughness: 0.35,
      emissive: '#ff8a4d',
      emissiveIntensity: 0,
    });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(POT_RADIUS, 0.055, 10, 48), this.rimMat);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 1.0;
    rim.castShadow = true;
    this.potGroup.add(rim);

    const handleMat = new THREE.MeshStandardMaterial({ color: '#8a4630', roughness: 0.5 });
    for (const side of [-1, 1]) {
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.05, 8, 14, Math.PI), handleMat);
      handle.position.set(side * (POT_RADIUS + 0.04), 0.82, 0);
      handle.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      handle.castShadow = true;
      this.potGroup.add(handle);
    }

    this.broth = new THREE.Mesh(
      new THREE.CircleGeometry(POT_RADIUS - 0.08, 48),
      new THREE.MeshStandardMaterial({ color: this.brothBaseColor.clone(), roughness: 0.3 })
    );
    this.broth.rotation.x = -Math.PI / 2;
    this.broth.position.y = BROTH_Y - STOVE_TOP;
    this.potGroup.add(this.broth);

    // ---- lid ----
    this.lidGroup = new THREE.Group();
    const lidMat = new THREE.MeshStandardMaterial({ color: '#d87a58', roughness: 0.35 });
    const lidDisc = new THREE.Mesh(new THREE.CylinderGeometry(POT_RADIUS + 0.08, POT_RADIUS + 0.08, 0.09, 48), lidMat);
    lidDisc.position.y = 0.045;
    lidDisc.castShadow = true;
    this.lidGroup.add(lidDisc);
    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 12, 8),
      new THREE.MeshStandardMaterial({ color: '#8a4630', roughness: 0.4 })
    );
    knob.position.y = 0.2;
    knob.castShadow = true;
    this.lidGroup.add(knob);
    this.applyLidPose(LID_ON_COUNTER);
    this.scene.add(this.lidGroup);

    // ---- cutting board ----
    this.boardGroup = new THREE.Group();
    this.boardGroup.position.set(-2.55, 0, 0.55);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(3.7, BOARD_TOP, 2.8),
      new THREE.MeshStandardMaterial({ color: '#d9ab74', roughness: 0.8 })
    );
    board.position.y = BOARD_TOP / 2;
    board.castShadow = true;
    board.receiveShadow = true;
    this.boardGroup.add(board);
    this.scene.add(this.boardGroup);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  /** World-space home positions for n ingredients laid out on the board. */
  slotPositions(n: number): THREE.Vector3[] {
    const cols = n <= 6 ? 3 : 4;
    const rows = Math.ceil(n / cols);
    const sx = cols === 3 ? 1.12 : 0.88;
    const sz = rows <= 2 ? 1.05 : 0.85;
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const rowCount = r === rows - 1 ? n - r * cols : cols;
      const xOff = (c - (rowCount - 1) / 2) * sx;
      const zOff = (r - (rows - 1) / 2) * sz;
      out.push(
        new THREE.Vector3(this.boardGroup.position.x + xOff, BOARD_TOP, this.boardGroup.position.z + zOff)
      );
    }
    return out;
  }

  // ---- lid control ----

  private applyLidPose(p: LidPose): void {
    this.lidGroup.position.copy(p.pos);
    this.lidGroup.rotation.set(0, 0, p.rotZ);
  }

  lidTo(where: 'pot' | 'counter', animated: boolean, onDone?: () => void): void {
    const to = where === 'pot' ? LID_ON_POT : LID_ON_COUNTER;
    if (!animated) {
      this.applyLidPose(to);
      this.lidMode = where;
      onDone?.();
      return;
    }
    this.lidTween = {
      from: { pos: this.lidGroup.position.clone(), rotZ: this.lidGroup.rotation.z },
      to,
      t: 0,
      dur: 0.7,
      arc: 1.1,
    };
    this.lidMode = 'tween';
    this.onLidDone = () => {
      this.lidMode = where;
      onDone?.();
    };
  }

  /** Escalation-phase lid rattle; only applies while the lid sits on the pot. */
  setLidJiggle(y: number, rot: number): void {
    this.lidJiggleY = y;
    this.lidJiggleRot = rot;
  }

  /** The completion moment: the lid launches off and clatters onto the counter. */
  popLid(): void {
    if (this.lidMode === 'pop' || this.lidMode === 'popped') return;
    this.lidMode = 'pop';
    this.lidVel.set(2.2 + Math.random() * 0.8, 6.4, 1.3 + Math.random() * 0.6);
    this.lidAngVel = 6 + Math.random() * 3;
    this.lidBounces = 0;
  }

  lidIsSettled(): boolean {
    return this.lidMode === 'popped' || this.lidMode === 'counter';
  }

  // ---- ambience hooks ----

  setFlame(target: number): void {
    this.flameTarget = target;
  }

  flash(): void {
    this.flashEnergy = 1;
  }

  bouncePot(strength = 1): void {
    this.squashVel -= 1.6 * strength;
  }

  setBrothColor(c: THREE.Color): void {
    this.broth.material.color.copy(c);
  }

  update(dt: number): void {
    this.time += dt;

    // lid tween (arcing onto / off of the pot)
    if (this.lidTween) {
      const tw = this.lidTween;
      tw.t += dt / tw.dur;
      const t = Math.min(1, tw.t);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // easeInOutQuad
      this.lidGroup.position.lerpVectors(tw.from.pos, tw.to.pos, e);
      this.lidGroup.position.y += Math.sin(t * Math.PI) * tw.arc;
      this.lidGroup.rotation.z = tw.from.rotZ + (tw.to.rotZ - tw.from.rotZ) * e;
      if (t >= 1) {
        this.lidTween = null;
        this.onLidDone?.();
        this.onLidDone = null;
      }
    }

    // lid pop physics
    if (this.lidMode === 'pop') {
      const g = -22;
      this.lidVel.y += g * dt;
      this.lidGroup.position.addScaledVector(this.lidVel, dt);
      this.lidGroup.rotation.z += this.lidAngVel * dt;
      const restY = this.lidGroup.position.x > 3.45 || Math.abs(this.lidGroup.position.z) > 1.75 ? 0 : STOVE_TOP;
      if (this.lidGroup.position.y <= restY && this.lidVel.y < 0) {
        this.lidGroup.position.y = restY;
        this.lidBounces++;
        audio.thud();
        this.lidVel.y *= -0.34;
        this.lidVel.x *= 0.6;
        this.lidVel.z *= 0.6;
        this.lidAngVel *= -0.45;
        if (this.lidBounces >= 3 || Math.abs(this.lidVel.y) < 0.8) {
          this.lidMode = 'popped';
        }
      }
    } else if (this.lidMode === 'popped') {
      // settle rotation flat
      this.lidGroup.rotation.z *= Math.pow(0.0005, dt);
      const r = this.lidGroup.rotation.z % (Math.PI * 2);
      if (Math.abs(r) < 0.02) this.lidGroup.rotation.z = 0;
    } else if (this.lidMode === 'pot') {
      this.lidGroup.position.set(LID_ON_POT.pos.x, LID_ON_POT.pos.y + this.lidJiggleY, LID_ON_POT.pos.z);
      this.lidGroup.rotation.z = this.lidJiggleRot;
    }

    // flame flicker
    this.flameLevel += (this.flameTarget - this.flameLevel) * Math.min(1, dt * 3);
    const t = this.time;
    const flicker = 0.78 + 0.22 * (Math.sin(t * 13.1) * 0.45 + Math.sin(t * 7.7) * 0.35 + Math.sin(t * 3.3) * 0.2 + 1) * 0.5;
    this.flameLight.intensity = this.flameLevel * 5.2 * flicker;
    this.burnerGlowMat.emissiveIntensity = this.flameLevel * 1.5 * flicker;

    // completion flash — a brief warm swell in exposure
    this.flashEnergy *= Math.pow(0.08, dt);
    this.renderer.toneMappingExposure = 1.12 + this.flashEnergy * 0.4;

    // pot rim highlight while an ingredient hovers over it
    this.highlight += (this.highlightTarget - this.highlight) * Math.min(1, dt * 10);
    this.rimMat.emissiveIntensity = this.highlight * 0.55;

    // receive-bounce squash
    const k = 90;
    const d = 9;
    this.squashVel += (-k * this.squash - d * this.squashVel) * dt;
    this.squash += this.squashVel * dt;
    const sy = 1 + this.squash;
    this.potGroup.scale.set(1 - this.squash * 0.4, sy, 1 - this.squash * 0.4);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
