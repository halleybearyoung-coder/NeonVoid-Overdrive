import * as THREE from 'three';
import { InputController } from '../core/InputController';
import { Loop } from '../core/Loop';
import { createRenderer, resizeRenderer } from '../core/Renderer';
import { createSeededRandom } from '../utils/random';

type Hazard = { mesh: THREE.Object3D; x: number; z: number; radius: number; hit: boolean; spin: number };
type Shard = { mesh: THREE.Object3D; x: number; z: number; taken: boolean };

const STAGES = [
  ['01', 'ION WAKE', '#19f8ff'], ['02', 'PRISM SCAR', '#ff3bd4'], ['03', 'NULL FOUNDRY', '#ff8b32'],
  ['04', 'COBALT CHASM', '#5086ff'], ['05', 'SERPENT ARRAY', '#6dff78'], ['06', 'GLITCH CATHEDRAL', '#bd65ff'],
  ['07', 'RED SHIFT', '#ff304f'], ['08', 'DARKLIGHT ENGINE', '#ffe25c'], ['09', 'VOID OVERDRIVE', '#ffffff'],
] as const;
const SEGMENT = 72;
const TOTAL = SEGMENT * STAGES.length;

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(54, 1, 0.1, 180);
  private readonly input: InputController;
  private readonly loop = new Loop((d, e) => this.update(d, e), () => this.renderer.render(this.scene, this.camera));
  private readonly player = new THREE.Group();
  private readonly hazards: Hazard[] = [];
  private readonly shards: Shard[] = [];
  private rng = createSeededRandom(9087);
  private speed = 11;
  private velocityZ = 0;
  private shield = 100;
  private score = 0;
  private stage = 0;
  private elapsed = 0;
  private trauma = 0;
  private flash = 0;
  private complete = false;
  private paused = false;
  private reducedMotion = false;
  private frame = 0;
  private readonly move = new THREE.Vector2();
  private readonly ui = {
    stage: this.el('#stage-value'), sector: this.el('#sector-name'), distance: this.el('#distance-value'),
    shield: this.el('#shield-fill'), charge: this.el('#charge-fill'), score: this.el('#score-value'),
    alert: this.el('#alert'), progress: this.el('#route-progress'), overlay: this.el('#completion-overlay'),
  };

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = createRenderer(canvas);
    this.renderer.toneMappingExposure = 1.32;
    this.renderer.shadowMap.enabled = true;
    this.input = new InputController(this.el('#touch-stick'), this.el('#touch-knob'), this.el('#dash-button'));
    this.buildWorld();
    this.installHooks();
    resizeRenderer(this.renderer, this.camera, 1.65);
    this.camera.position.set(-12, 8, 13);
    this.lookCamera();
  }

  start(): void { this.loop.start(); }
  dispose(): void { this.loop.stop(); this.input.dispose(); this.renderer.dispose(); }

  private buildWorld(): void {
    this.scene.background = new THREE.Color('#02020a');
    this.scene.fog = new THREE.FogExp2('#050416', 0.014);
    this.scene.add(new THREE.HemisphereLight('#7adfff', '#070314', 1.4));
    const key = new THREE.DirectionalLight('#e8f7ff', 2.7); key.position.set(-6, 14, 9); key.castShadow = true; this.scene.add(key);
    const stars = new THREE.BufferGeometry();
    const pos = new Float32Array(3600);
    for (let i = 0; i < 1200; i++) { pos[i * 3] = this.rng() * TOTAL; pos[i * 3 + 1] = this.rng() * 44 - 10; pos[i * 3 + 2] = this.rng() * 90 - 45; }
    stars.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: '#a9d8ff', size: .09, transparent: true, opacity: .72 })));
    this.makeShip();
    for (let s = 0; s < STAGES.length; s++) this.makeStage(s);
    this.scene.add(this.player);
  }

  private centerAt(x: number): number {
    const s = Math.max(0, Math.min(8, Math.floor(x / SEGMENT)));
    const t = (x - s * SEGMENT) / SEGMENT;
    const amp = 3.5 + (s % 3) * 1.2;
    return Math.sin((t * (2.2 + s * .22) + s * .41) * Math.PI) * amp + Math.sin(x * .047) * 1.5;
  }

  private makeStage(s: number): void {
    const color = STAGES[s][2];
    const neon = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .8 });
    const dark = new THREE.MeshStandardMaterial({ color: '#0b0b18', metalness: .88, roughness: .28, emissive: color, emissiveIntensity: .08 });
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= 48; i++) { const x = s * SEGMENT + i * SEGMENT / 48; points.push(new THREE.Vector3(x, 0, this.centerAt(x))); }
    const curve = new THREE.CatmullRomCurve3(points);
    const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, .065, 6, false), neon); rail.position.y = .03; this.scene.add(rail);
    for (const side of [-1, 1]) {
      const sideCurve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p.x, .08, p.z + side * 6.2)));
      this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(sideCurve, 160, .09, 6, false), neon));
    }
    for (let i = 0; i < 18; i++) {
      const x = s * SEGMENT + i * 4;
      const z = this.centerAt(x);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.3, .05, .12), neon); stripe.position.set(x, .02, z); stripe.rotation.y = Math.atan2(this.centerAt(x + .2) - z, .2); this.scene.add(stripe);
      if (i % 3 === 0) {
        const arch = new THREE.Group();
        const beam = new THREE.Mesh(new THREE.BoxGeometry(.28, 5.6, .28), dark);
        const top = new THREE.Mesh(new THREE.BoxGeometry(.28, .28, 13), neon); top.position.y = 5.4; arch.add(top);
        const a = beam.clone(); a.position.set(0, 2.7, -6.3); const b = beam.clone(); b.position.set(0, 2.7, 6.3); arch.add(a, b); arch.position.set(x, 0, z); this.scene.add(arch);
      }
    }
    const gate = this.makeGate(color); gate.position.set(s * SEGMENT + 2, 0, this.centerAt(s * SEGMENT + 2)); this.scene.add(gate);
    for (let i = 0; i < 10; i++) {
      const x = s * SEGMENT + 10 + i * 5.7 + this.rng() * 2;
      const z = this.centerAt(x) + (this.rng() - .5) * 8.5;
      const hazard = this.makeHazard(s, color); hazard.position.set(x, 1.15, z); this.scene.add(hazard);
      this.hazards.push({ mesh: hazard, x, z, radius: 1.15, hit: false, spin: .5 + this.rng() * 1.4 });
    }
    for (let i = 0; i < 7; i++) {
      const x = s * SEGMENT + 7 + i * 9;
      const z = this.centerAt(x) + Math.sin(i * 2.3 + s) * 3.4;
      const shard = this.makeShard(color); shard.position.set(x, 1.2, z); this.scene.add(shard);
      this.shards.push({ mesh: shard, x, z, taken: false });
    }
    for (let i = 0; i < 30; i++) {
      const x = s * SEGMENT + this.rng() * SEGMENT;
      const side = this.rng() > .5 ? 1 : -1;
      const tower = new THREE.Group();
      const h = 1.5 + this.rng() * 8;
      const core = new THREE.Mesh(new THREE.CylinderGeometry(.25 + this.rng() * .5, .6, h, 5), dark); core.position.y = h / 2;
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(.45 + this.rng() * .35), neon); cap.position.y = h + .25;
      tower.add(core, cap); tower.position.set(x, -.2, this.centerAt(x) + side * (9 + this.rng() * 16)); this.scene.add(tower);
    }
  }

  private makeShip(): void {
    const shell = new THREE.MeshStandardMaterial({ color: '#dcecff', metalness: .82, roughness: .18, emissive: '#13405d', emissiveIntensity: .36 });
    const cyan = new THREE.MeshBasicMaterial({ color: '#19f8ff' });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(.45, 1.5, 5, 12), shell); body.rotation.z = Math.PI / 2; body.castShadow = true; this.player.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(.43, 1.2, 6), shell); nose.rotation.z = -Math.PI / 2; nose.position.x = 1.3; this.player.add(nose);
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.35, .1, 1.65), shell); wing.position.set(-.18, -.05, side * .78); wing.rotation.y = side * .18; this.player.add(wing);
      const engine = new THREE.Mesh(new THREE.CylinderGeometry(.19, .26, .72, 10), cyan); engine.rotation.z = Math.PI / 2; engine.position.set(-1.12, 0, side * .55); this.player.add(engine);
      const trail = new THREE.Mesh(new THREE.ConeGeometry(.18, 2.8, 10, 1, true), new THREE.MeshBasicMaterial({ color: side > 0 ? '#ff35c8' : '#19f8ff', transparent: true, opacity: .32, side: THREE.DoubleSide }));
      trail.rotation.z = Math.PI / 2; trail.position.set(-2.5, 0, side * .55); this.player.add(trail);
    }
    this.player.position.set(0, 1.25, 0);
  }

  private makeGate(color: string): THREE.Group {
    const g = new THREE.Group(); const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < 3; i++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(4.6 - i * .36, .07 + i * .025, 6, 48), mat); ring.rotation.y = Math.PI / 2; ring.position.x = i * .32; g.add(ring); }
    return g;
  }

  private makeHazard(stage: number, color: string): THREE.Group {
    const g = new THREE.Group(); const hot = new THREE.MeshBasicMaterial({ color }); const black = new THREE.MeshStandardMaterial({ color: '#090912', metalness: .9, roughness: .18 });
    if (stage % 3 === 0) { for (let i = 0; i < 3; i++) { const blade = new THREE.Mesh(new THREE.BoxGeometry(.22, 3.2, .58), i === 1 ? hot : black); blade.rotation.x = i * Math.PI / 3; g.add(blade); } }
    else if (stage % 3 === 1) { const core = new THREE.Mesh(new THREE.IcosahedronGeometry(.85, 1), black); g.add(core); for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(1.15 + i * .22, .05, 5, 24), hot); r.rotation.set(i, i * .7, i * .2); g.add(r); } }
    else { const core = new THREE.Mesh(new THREE.OctahedronGeometry(.92), hot); g.add(core); for (let i = 0; i < 6; i++) { const spike = new THREE.Mesh(new THREE.ConeGeometry(.14, 1.5, 5), black); spike.position.setFromSphericalCoords(1.2, (i % 3 + 1) * .8, i * 1.7); spike.lookAt(0, 0, 0); g.add(spike); } }
    return g;
  }

  private makeShard(color: string): THREE.Group {
    const g = new THREE.Group(); const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.3, metalness: .45, roughness: .12 });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(.45, 0), mat); const ring = new THREE.Mesh(new THREE.TorusGeometry(.75, .04, 5, 24), new THREE.MeshBasicMaterial({ color })); ring.rotation.x = Math.PI / 2; g.add(gem, ring); return g;
  }

  private update(delta: number, elapsed: number): void {
    this.frame++;
    if (this.paused || this.complete) { this.diagnostics(); return; }
    delta = Math.min(delta, .05); this.elapsed += delta; this.input.readMovement(this.move);
    const boost = this.input.isDashHeld(); const targetSpeed = boost ? 18 : 11 + this.stage * .45;
    this.speed = THREE.MathUtils.damp(this.speed, targetSpeed, 3.5, delta);
    this.velocityZ = THREE.MathUtils.damp(this.velocityZ, this.move.y * 10, 7, delta);
    this.player.position.x += this.speed * delta; this.player.position.z += this.velocityZ * delta;
    const center = this.centerAt(this.player.position.x); this.player.position.z = THREE.MathUtils.clamp(this.player.position.z, center - 6.1, center + 6.1);
    this.player.rotation.x = THREE.MathUtils.damp(this.player.rotation.x, -this.velocityZ * .035, 7, delta);
    this.player.rotation.y = THREE.MathUtils.damp(this.player.rotation.y, (center - this.centerAt(this.player.position.x + 1)) * .08, 5, delta);
    this.player.position.y = 1.25 + (this.reducedMotion ? 0 : Math.sin(elapsed * 7) * .08);
    this.stage = THREE.MathUtils.clamp(Math.floor(this.player.position.x / SEGMENT), 0, 8);
    for (const h of this.hazards) {
      if (Math.abs(h.x - this.player.position.x) < 18 && !this.reducedMotion) h.mesh.rotation.x += delta * h.spin;
      if (!h.hit && Math.abs(h.x - this.player.position.x) < 1.1 && Math.abs(h.z - this.player.position.z) < h.radius) {
        h.hit = true; h.mesh.visible = false; this.shield = Math.max(0, this.shield - 24); this.trauma = 1; this.flash = 1; this.ui.alert.textContent = 'HULL IMPACT // VECTOR CORRECT'; this.ui.alert.classList.add('active');
        window.setTimeout(() => this.ui.alert.classList.remove('active'), 700);
        if (this.shield <= 0) this.restartSector();
      }
    }
    for (const s of this.shards) {
      if (!s.taken && Math.abs(s.x - this.player.position.x) < 1.25 && Math.abs(s.z - this.player.position.z) < 1.1) { s.taken = true; s.mesh.visible = false; this.score++; this.shield = Math.min(100, this.shield + 5); this.flash = .4; }
      if (!s.taken && Math.abs(s.x - this.player.position.x) < 24 && !this.reducedMotion) { s.mesh.rotation.y += delta * 2.4; s.mesh.position.y = 1.2 + Math.sin(elapsed * 4 + s.x) * .18; }
    }
    if (this.player.position.x >= TOTAL - 2) { this.complete = true; this.ui.overlay.classList.add('active'); }
    this.updateCamera(delta, elapsed); this.updateUi(); this.diagnostics();
  }

  private updateCamera(delta: number, elapsed: number): void {
    this.trauma = Math.max(0, this.trauma - delta * 1.8); this.flash = Math.max(0, this.flash - delta * 4);
    const shake = this.reducedMotion ? 0 : this.trauma * this.trauma;
    const target = new THREE.Vector3(this.player.position.x - 12, 8.3, this.player.position.z + 13);
    target.x += Math.sin(elapsed * 49) * shake * .4; target.z += Math.cos(elapsed * 43) * shake * .5;
    this.camera.position.lerp(target, 1 - Math.exp(-delta * 6)); this.lookCamera();
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, this.input.isDashHeld() ? 61 : 54, 5, delta); this.camera.updateProjectionMatrix();
    this.canvas.style.filter = this.flash > 0 ? `brightness(${1 + this.flash * .8}) saturate(${1 + this.flash})` : '';
  }

  private lookCamera(): void { this.camera.lookAt(this.player.position.x + 9, .9, this.player.position.z); }
  private restartSector(): void { this.shield = 100; this.player.position.x = this.stage * SEGMENT + 3; this.player.position.z = this.centerAt(this.player.position.x); this.hazards.filter(h => h.x >= this.stage * SEGMENT && h.x < (this.stage + 1) * SEGMENT).forEach(h => { h.hit = false; h.mesh.visible = true; }); }
  private updateUi(): void {
    const stageData = STAGES[this.stage] ?? STAGES[0];
    this.ui.stage.textContent = stageData[0]; this.ui.sector.textContent = stageData[1]; this.ui.sector.style.color = stageData[2];
    this.ui.distance.textContent = `${Math.floor(this.player.position.x).toString().padStart(3, '0')} / ${TOTAL}`;
    this.ui.shield.style.width = `${this.shield}%`; this.ui.charge.style.width = `${Math.min(100, (this.speed - 11) / 7 * 100)}%`; this.ui.score.textContent = String(this.score).padStart(2, '0');
    this.ui.progress.style.width = `${Math.min(100, this.player.position.x / TOTAL * 100)}%`;
  }
  private installHooks(): void {
    window.__THREE_GAME_TEST_HOOKS__ = { seed: (v: number) => { this.rng = createSeededRandom(v); }, setState: (n: string) => { if (n === 'active-play') this.reset(); if (n === 'complete') { this.player.position.x = TOTAL - 3; } }, setPausedForScreenshot: (v: boolean) => { this.paused = v; }, setReducedMotion: (v: boolean) => { this.reducedMotion = v; }, hideDebugUi: () => {} };
    this.ui.overlay.addEventListener('click', () => this.reset());
  }
  private reset(): void { this.complete = false; this.shield = 100; this.score = 0; this.stage = 0; this.player.position.set(0, 1.25, 0); this.ui.overlay.classList.remove('active'); for (const h of this.hazards) { h.hit = false; h.mesh.visible = true; } for (const s of this.shards) { s.taken = false; s.mesh.visible = true; } }
  private diagnostics(): void { const r = this.renderer.info; window.__THREE_GAME_DIAGNOSTICS__ = { frame: this.frame, elapsed: this.elapsed, score: this.score, targetScore: this.shards.length, complete: this.complete, stage: this.stage + 1, shield: this.shield, player: { position: { x: this.player.position.x, y: this.player.position.y, z: this.player.position.z }, speed: this.speed }, renderer: { calls: r.render.calls, triangles: r.render.triangles, geometries: r.memory.geometries, textures: r.memory.textures }, canvas: { clientWidth: this.canvas.clientWidth, clientHeight: this.canvas.clientHeight, width: this.canvas.width, height: this.canvas.height, dpr: Math.min(devicePixelRatio || 1, 1.65) } }; }
  private el(selector: string): HTMLElement { const e = document.querySelector<HTMLElement>(selector); if (!e) throw new Error(`Missing ${selector}`); return e; }
}
