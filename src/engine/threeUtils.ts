import * as THREE from 'three';
import type { GraphicsQuality } from './settings';

export type SkyPreset =
  | 'coastal'
  | 'neon-city'
  | 'desert-canyon'
  | 'mountain-touge'
  | 'archipelago'
  | 'storm-valley'
  | 'orbital-canyon';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createThreeRenderer(
  canvas: HTMLCanvasElement,
  quality: GraphicsQuality
): THREE.WebGLRenderer | null {
  try {
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(quality === 'high' ? Math.min(dpr, 2) : Math.min(dpr, 1.25));
    renderer.shadowMap.enabled = quality === 'high';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    return renderer;
  } catch {
    return null;
  }
}

export function resizeThreeRenderer(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  quality: GraphicsQuality
): void {
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(quality === 'high' ? Math.min(dpr, 2) : Math.min(dpr, 1.25));
  renderer.setSize(width, height, false);
  camera.aspect = width / Math.max(1, height);
  camera.updateProjectionMatrix();
}

interface SkyColors {
  zenith: string;
  mid: string;
  horizon: string;
  ground: string;
  sunColor: string;
  sunDir: [number, number, number];
  fogColor: string;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  dirColor: number;
  dirIntensity: number;
  stars?: boolean;
}

const SKY_PRESETS: Record<SkyPreset, SkyColors> = {
  coastal: {
    zenith: '#0f5298',
    mid: '#4492d4',
    horizon: '#ffcf96',
    ground: '#0c3f59',
    sunColor: '#fff3cf',
    sunDir: [0.65, 0.32, -0.68],
    fogColor: '#a8cbe0',
    fogDensity: 0.00072,
    hemiSky: 0x99d1ff,
    hemiGround: 0x3b6355,
    hemiIntensity: 1.0,
    dirColor: 0xfff0d4,
    dirIntensity: 2.35,
  },
  'neon-city': {
    zenith: '#060a18',
    mid: '#111d38',
    horizon: '#3e214a',
    ground: '#0a0f1c',
    sunColor: '#a8d8ff',
    sunDir: [-0.45, 0.55, -0.7],
    fogColor: '#12182d',
    fogDensity: 0.0024,
    hemiSky: 0x5c85d6,
    hemiGround: 0x2b1b38,
    hemiIntensity: 0.78,
    dirColor: 0x9bc4ff,
    dirIntensity: 1.75,
    stars: true,
  },
  'desert-canyon': {
    zenith: '#2f65a3',
    mid: '#d98a5f',
    horizon: '#ffd59c',
    ground: '#8c4324',
    sunColor: '#fff1cc',
    sunDir: [0.5, 0.28, -0.82],
    fogColor: '#dfa67c',
    fogDensity: 0.0015,
    hemiSky: 0xffd199,
    hemiGround: 0x733a1e,
    hemiIntensity: 0.95,
    dirColor: 0xffe4b8,
    dirIntensity: 2.45,
  },
  'mountain-touge': {
    zenith: '#0f2338',
    mid: '#2c4f69',
    horizon: '#e08b63',
    ground: '#16261f',
    sunColor: '#ffe1b5',
    sunDir: [-0.6, 0.26, -0.75],
    fogColor: '#4c5f73',
    fogDensity: 0.0021,
    hemiSky: 0x8bb4d4,
    hemiGround: 0x1e3326,
    hemiIntensity: 0.9,
    dirColor: 0xffd9b0,
    dirIntensity: 2.0,
  },
  archipelago: {
    zenith: '#0d3f75',
    mid: '#3876ad',
    horizon: '#ffb57a',
    ground: '#0a3352',
    sunColor: '#fff2c9',
    sunDir: [0.7, 0.25, -0.66],
    fogColor: '#7ea5c4',
    fogDensity: 0.00072,
    hemiSky: 0x9bd2ff,
    hemiGround: 0x14455e,
    hemiIntensity: 1.05,
    dirColor: 0xffe9c7,
    dirIntensity: 2.45,
  },
  'storm-valley': {
    zenith: '#0a1019',
    mid: '#1f2b3a',
    horizon: '#405166',
    ground: '#151c24',
    sunColor: '#cce0f5',
    sunDir: [0.3, 0.65, -0.7],
    fogColor: '#293545',
    fogDensity: 0.0011,
    hemiSky: 0x6f8aa8,
    hemiGround: 0x1b222c,
    hemiIntensity: 0.85,
    dirColor: 0xc2daf5,
    dirIntensity: 1.7,
  },
  'orbital-canyon': {
    zenith: '#02040a',
    mid: '#081024',
    horizon: '#1e3c6b',
    ground: '#050814',
    sunColor: '#d9f0ff',
    sunDir: [0.45, 0.42, -0.78],
    fogColor: '#0c1a33',
    fogDensity: 0.00058,
    hemiSky: 0x5c9eff,
    hemiGround: 0x1f1233,
    hemiIntensity: 0.8,
    dirColor: 0xddf2ff,
    dirIntensity: 2.2,
    stars: true,
  },
};

export interface SkySetup {
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  skyMesh: THREE.Mesh;
}

export function createSkyAndEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  preset: SkyPreset,
  enableShadows: boolean
): SkySetup {
  const cfg = SKY_PRESETS[preset];
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext('2d')!;

  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, cfg.zenith);
  grad.addColorStop(0.32, cfg.mid);
  grad.addColorStop(0.5, cfg.horizon);
  grad.addColorStop(0.58, cfg.ground);
  grad.addColorStop(1.0, cfg.ground);
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);

  // Subtle stars in night/orbital skies
  if (cfg.stars) {
    const rand = seeded(preset === 'neon-city' ? 701 : 809);
    for (let i = 0; i < 220; i++) {
      const sx = rand() * 512;
      const sy = rand() * 116;
      const alpha = 0.25 + rand() * 0.7;
      g.fillStyle = `rgba(240, 248, 255, ${alpha})`;
      g.fillRect(sx, sy, rand() < 0.15 ? 2 : 1, rand() < 0.15 ? 2 : 1);
    }
  }

  // Subtle wispy horizon cirrus streaks instead of heavy stretched ovals
  const rand = seeded(preset.length * 131);
  for (let i = 0; i < 18; i++) {
    const cx = rand() * 512;
    const cy = 96 + rand() * 28;
    const cw = 18 + rand() * 42;
    const ch = 1.5 + rand() * 2.5;
    const gradBand = g.createLinearGradient(cx - cw, cy, cx + cw, cy);
    const alpha = preset === 'storm-valley' ? 0.22 : 0.11;
    const col = preset === 'storm-valley' ? `18, 26, 38` : `255, 245, 232`;
    gradBand.addColorStop(0, `rgba(${col}, 0)`);
    gradBand.addColorStop(0.5, `rgba(${col}, ${alpha})`);
    gradBand.addColorStop(1, `rgba(${col}, 0)`);
    g.fillStyle = gradBand;
    g.fillRect(cx - cw, cy - ch * 0.5, cw * 2, ch);
  }

  // Glowing sun/moon disk
  const sunX = 256;
  const sunY = 104;
  const sunGlow = g.createRadialGradient(sunX, sunY, 4, sunX, sunY, 54);
  sunGlow.addColorStop(0, cfg.sunColor);
  sunGlow.addColorStop(0.22, preset === 'neon-city' ? 'rgba(165, 205, 255, 0.5)' : 'rgba(255, 200, 140, 0.55)');
  sunGlow.addColorStop(1, 'rgba(255, 200, 140, 0)');
  g.fillStyle = sunGlow;
  g.beginPath();
  g.arc(sunX, sunY, 54, 0, Math.PI * 2);
  g.fill();

  const skyTex = new THREE.CanvasTexture(canvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  skyTex.mapping = THREE.EquirectangularReflectionMapping;

  // Bake environment cubemap so metallic clearcoat cars & jets reflect the sky!
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromEquirectangular(skyTex);
  scene.environment = envRT.texture;
  pmrem.dispose();

  const skyGeo = new THREE.SphereGeometry(2400, 32, 20);
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyMesh);

  scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);

  const hemiLight = new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGround, cfg.hemiIntensity);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(cfg.dirColor, cfg.dirIntensity);
  sunLight.position.set(cfg.sunDir[0] * 320, cfg.sunDir[1] * 320, cfg.sunDir[2] * 320);
  if (enableShadows) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 480;
    const d = 140;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0008;
  }
  scene.add(sunLight);
  scene.add(sunLight.target);

  return { sunLight, hemiLight, skyMesh };
}

export function createRoadTexture(wet: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext('2d')!;
  const rand = seeded(wet ? 5050 : 3030);

  g.fillStyle = wet ? '#1c232d' : '#2a2f36';
  g.fillRect(0, 0, 512, 512);

  // Darkened twin tire tracks / rubber racing groove
  g.fillStyle = wet ? 'rgba(6, 9, 14, 0.34)' : 'rgba(10, 12, 16, 0.22)';
  g.fillRect(104, 0, 78, 512);
  g.fillRect(330, 0, 78, 512);

  // Fine photographic asphalt micro-aggregate (no chunky polka dots)
  for (let i = 0; i < 32000; i++) {
    const x = Math.floor(rand() * 512);
    const y = Math.floor(rand() * 512);
    const lum = wet ? 22 + Math.floor(rand() * 24) : 34 + Math.floor(rand() * 24);
    g.fillStyle = `rgb(${lum},${lum + (wet ? 3 : 2)},${lum + (wet ? 7 : 3)})`;
    g.fillRect(x, y, rand() < 0.72 ? 1 : 2, 1);
  }

  // Wet micro-specular glints
  if (wet) {
    for (let i = 0; i < 1400; i++) {
      const x = Math.floor(rand() * 512);
      const y = Math.floor(rand() * 512);
      g.fillStyle = 'rgba(170, 215, 255, 0.1)';
      g.fillRect(x, y, 2, 1);
    }
  }

  // Crisp weathered white outer shoulder lines
  g.fillStyle = 'rgba(235, 239, 245, 0.9)';
  g.fillRect(16, 0, 12, 512);
  g.fillRect(484, 0, 12, 512);

  // Subtle dashed center lane line
  g.fillStyle = wet ? 'rgba(255, 200, 65, 0.72)' : 'rgba(240, 208, 86, 0.78)';
  g.fillRect(250, 24, 12, 160);
  g.fillRect(250, 280, 12, 160);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWaterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const g = canvas.getContext('2d')!;
  const rand = seeded(9091);

  g.fillStyle = '#0d5478';
  g.fillRect(0, 0, 256, 256);

  // Layered wave troughs & crests (periodic horizontal bands)
  for (let i = 0; i < 420; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 14 + rand() * 34;
    const h = 1.5 + rand() * 2.5;
    const light = rand() < 0.48;
    g.fillStyle = light ? 'rgba(130, 210, 242, 0.14)' : 'rgba(5, 32, 52, 0.22)';
    g.beginPath();
    g.ellipse(x, y, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
    g.fill();
    // Wrap horizontally & vertically for seamless tiling
    if (x + w * 0.5 > 256) {
      g.beginPath();
      g.ellipse(x - 256, y, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
      g.fill();
    }
    if (x - w * 0.5 < 0) {
      g.beginPath();
      g.ellipse(x + 256, y, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Subtle sunlit sea-foam sparkles
  for (let i = 0; i < 240; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    g.fillStyle = 'rgba(215, 242, 255, 0.16)';
    g.fillRect(x, y, 2 + rand() * 4, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCurbTexture(colorA: string, colorB: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const g = canvas.getContext('2d')!;
  g.fillStyle = colorA;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = colorB;
  g.fillRect(0, 64, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBuildingTexture(night: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const g = canvas.getContext('2d')!;
  const rand = seeded(night ? 819 : 219);
  g.fillStyle = night ? '#121826' : '#39414d';
  g.fillRect(0, 0, 128, 256);

  for (let y = 8; y < 248; y += 16) {
    for (let x = 8; x < 120; x += 16) {
      const lit = rand() < (night ? 0.56 : 0.25);
      if (lit) {
        g.fillStyle =
          rand() < 0.22
            ? '#38bdf8'
            : rand() < 0.35
            ? '#fb7185'
            : '#fde68a';
      } else {
        g.fillStyle = night ? '#1b2436' : '#26303d';
      }
      g.fillRect(x, y, 10, 10);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCheckerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const g = canvas.getContext('2d')!;
  const sz = 16;
  for (let y = 0; y < 64; y += sz) {
    for (let x = 0; x < 256; x += sz) {
      g.fillStyle = (x / sz + y / sz) % 2 === 0 ? '#f8fafc' : '#11161d';
      g.fillRect(x, y, sz, sz);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface PoolParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  sizeStart: number;
  sizeEnd: number;
  color: THREE.Color;
}

/**
 * Zero-GC pooled 3D particle emitter using a single InstancedMesh draw call.
 */
export class ParticlePool3D {
  public readonly mesh: THREE.InstancedMesh;
  private pool: PoolParticle[] = [];
  private cursor = 0;
  private dummy = new THREE.Object3D();

  constructor(maxCount = 160) {
    const geo = new THREE.SphereGeometry(1, 6, 5);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, maxCount);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < maxCount; i++) {
      this.pool.push({
        active: false,
        x: 0,
        y: -9999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        sizeStart: 0.5,
        sizeEnd: 0,
        color: new THREE.Color(0xffffff),
      });
      this.dummy.position.set(0, -9999, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
    sizeStart: number,
    sizeEnd: number,
    maxLife: number
  ): void {
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.sizeStart = sizeStart;
    p.sizeEnd = sizeEnd;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color.setHex(colorHex);
  }

  public update(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.dummy.position.set(0, -9999, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = 1 - p.life / p.maxLife;
      const sz = Math.max(0.01, p.sizeStart + (p.sizeEnd - p.sizeStart) * t);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.scale.setScalar(sz);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, p.color);
    }
    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }
}

export function disposeThreeContext(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose();
        m.dispose();
      }
    }
  });
  if (scene.environment) {
    scene.environment.dispose();
    scene.environment = null;
  }
  renderer.dispose();
}
