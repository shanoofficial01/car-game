import * as THREE from 'three';
import { drawRoundRect, FloatingTextManager, formatRaceTime, ordinalSuffix } from '../../engine/canvasUtils';
import { getSettings } from '../../engine/settings';
import {
  createBuildingTexture,
  createCheckerTexture,
  createCurbTexture,
  createRoadTexture,
  createSkyAndEnvironment,
  createThreeRenderer,
  createWaterTexture,
  disposeThreeContext,
  ParticlePool3D,
  resizeThreeRenderer,
  type SkySetup,
} from '../../engine/threeUtils';
import { projectPointToSpline } from '../spline';
import { buildCarMesh3D, type CarMeshRig } from './carMesh';
import { getTrackElevation } from './elevation';
import type { CarEntityRender } from './renderer';
import { CAR_LIVERIES } from './roster';
import type { CarTrackDef } from './tracks';

const WORLD_SCALE = 0.15;

interface Car3DRenderArgs {
  ctx2d: CanvasRenderingContext2D;
  width: number;
  height: number;
  track: CarTrackDef;
  cars: CarEntityRender[];
  localCarId: string;
  lapsTotal: number;
  raceTime: number;
  callouts: FloatingTextManager;
  shakeAmount: number;
  dt: number;
  shockwaveMap: Map<string, boolean>;
}

function buildTrackRibbon(
  track: CarTrackDef,
  halfWidth: number,
  yOffset: number,
  uvRepeatT: number,
  sideMin: number,
  sideMax: number
): THREE.BufferGeometry {
  const pts = track.spline.points;
  const n = pts.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const idx = i % n;
    const p = pts[idx];
    const norm = track.spline.normals[idx];
    const prog = track.spline.arcLengths[idx] / (track.spline.totalLength || 1);
    const y = getTrackElevation(track.id, prog) + yOffset;
    const v = (i / n) * uvRepeatT;

    const lx = (p.x + norm.x * sideMin * halfWidth) * WORLD_SCALE;
    const lz = (p.y + norm.y * sideMin * halfWidth) * WORLD_SCALE;
    const rx = (p.x + norm.x * sideMax * halfWidth) * WORLD_SCALE;
    const rz = (p.y + norm.y * sideMax * halfWidth) * WORLD_SCALE;

    positions.push(lx, y, lz, rx, y, rz);
    uvs.push(0, v, 1, v);

    if (i < n) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildBarrierWall(
  track: CarTrackDef,
  side: -1 | 1,
  wallOffset: number,
  wallHeight: number
): THREE.BufferGeometry {
  const pts = track.spline.points;
  const n = pts.length;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const idx = i % n;
    const p = pts[idx];
    const norm = track.spline.normals[idx];
    const prog = track.spline.arcLengths[idx] / (track.spline.totalLength || 1);
    const y = getTrackElevation(track.id, prog);
    const x = (p.x + norm.x * side * wallOffset) * WORLD_SCALE;
    const z = (p.y + norm.y * side * wallOffset) * WORLD_SCALE;
    positions.push(x, y - 0.5, z, x, y + wallHeight, z);

    if (i < n) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (side > 0) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildEmbankmentWall(
  track: CarTrackDef,
  side: -1 | 1,
  topOffset: number,
  bottomOffset: number,
  bottomY: number
): THREE.BufferGeometry {
  const pts = track.spline.points;
  const n = pts.length;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const idx = i % n;
    const p = pts[idx];
    const norm = track.spline.normals[idx];
    const prog = track.spline.arcLengths[idx] / (track.spline.totalLength || 1);
    const yTop = getTrackElevation(track.id, prog) - 0.3;
    const tx = (p.x + norm.x * side * topOffset) * WORLD_SCALE;
    const tz = (p.y + norm.y * side * topOffset) * WORLD_SCALE;
    const bx = (p.x + norm.x * side * bottomOffset) * WORLD_SCALE;
    const bz = (p.y + norm.y * side * bottomOffset) * WORLD_SCALE;
    positions.push(bx, bottomY, bz, tx, yTop, tz);

    if (i < n) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (side > 0) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export class CarRaceRenderer3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sky: SkySetup;
  private carRigs = new Map<string, CarMeshRig>();
  private particles: ParticlePool3D;
  private track: CarTrackDef;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camInit = false;
  private wheelSpin = 0;

  private constructor(
    renderer: THREE.WebGLRenderer,
    track: CarTrackDef
  ) {
    this.renderer = renderer;
    this.track = track;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 4500);

    const settings = getSettings();
    const high = settings.graphicsQuality === 'high';
    this.sky = createSkyAndEnvironment(renderer, this.scene, track.id, high);

    this.particles = new ParticlePool3D(180);
    this.scene.add(this.particles.mesh);

    this.buildWorld(track, high);
  }

  public static tryCreate(canvas: HTMLCanvasElement, track: CarTrackDef): CarRaceRenderer3D | null {
    const renderer = createThreeRenderer(canvas, getSettings().graphicsQuality);
    if (!renderer) return null;
    return new CarRaceRenderer3D(renderer, track);
  }

  private buildWorld(track: CarTrackDef, enableShadows: boolean): void {
    const hw = track.roadHalfWidth;
    const isWet = track.id === 'neon-city';
    const repeatT = Math.round(track.spline.totalLength / 210);

    // Wide ground/ocean base plane underneath elevated circuit
    const groundGeo = new THREE.PlaneGeometry(3600, 3600);
    groundGeo.rotateX(-Math.PI / 2);
    const isCoastal = track.id === 'coastal';
    const waterTex = isCoastal ? createWaterTexture() : null;
    if (waterTex) {
      waterTex.repeat.set(54, 54);
    }
    const groundColor = isCoastal
      ? 0xffffff
      : track.id === 'desert-canyon'
      ? 0x9c5433
      : track.id === 'mountain-touge'
      ? 0x1b3024
      : 0x121621;
    const groundMat = new THREE.MeshStandardMaterial({
      color: groundColor,
      map: waterTex,
      roughness: isCoastal ? 0.44 : 0.92,
      metalness: isCoastal ? 0.16 : 0.02,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.y = -4.5;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Wide runoff skirt / highway embankment under the road
    const skirtGeo = buildTrackRibbon(track, hw, -0.35, repeatT, -1.62, 1.62);
    const skirtColor = isCoastal
      ? 0xc9b07c
      : track.id === 'desert-canyon'
      ? 0xb5693c
      : track.id === 'mountain-touge'
      ? 0x35403d
      : 0x1e2532;
    const skirt = new THREE.Mesh(
      skirtGeo,
      new THREE.MeshStandardMaterial({ color: skirtColor, roughness: 0.95, side: THREE.DoubleSide })
    );
    skirt.receiveShadow = true;
    this.scene.add(skirt);

    // Sloped retaining embankment walls dropping from road skirt down into ground/ocean
    const bankMat = new THREE.MeshStandardMaterial({
      color: isCoastal ? 0x6b7280 : track.id === 'desert-canyon' ? 0x7c3a1d : 0x2c3440,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    for (const side of [-1, 1] as const) {
      const bank = new THREE.Mesh(buildEmbankmentWall(track, side, hw * 1.62, hw * 1.92, -6.0), bankMat);
      bank.receiveShadow = true;
      this.scene.add(bank);
    }

    // Main asphalt road mesh
    const roadTex = createRoadTexture(isWet);
    const roadGeo = buildTrackRibbon(track, hw, 0, repeatT, -1.0, 1.0);
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: isWet ? 0.28 : 0.84,
      metalness: isWet ? 0.26 : 0.04,
      side: THREE.DoubleSide,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);

    // FIA red/white or amber/dark rumble curbing on both edges (crisp 7x repeat)
    const curbTex = createCurbTexture(
      track.id === 'desert-canyon' ? '#f59e0b' : track.id === 'neon-city' ? '#00e5ff' : '#dc2626',
      track.id === 'neon-city' ? '#ff3b6b' : '#f1f5f9'
    );
    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    for (const [sMin, sMax] of [
      [-1.12, -1.0],
      [1.0, 1.12],
    ] as const) {
      const curbMesh = new THREE.Mesh(buildTrackRibbon(track, hw, 0.06, repeatT * 7.0, sMin, sMax), curbMat);
      curbMesh.receiveShadow = true;
      this.scene.add(curbMesh);
    }

    // Raised 3D outer concrete/Armco barrier walls aligned with physics barrierDist = hw + 24
    const wallMat = new THREE.MeshStandardMaterial({
      color: track.id === 'neon-city' ? 0x334155 : 0x7c8694,
      metalness: 0.55,
      roughness: 0.45,
      side: THREE.DoubleSide,
    });
    for (const side of [-1, 1] as const) {
      const wall = new THREE.Mesh(buildBarrierWall(track, side, hw + 32, 1.55), wallMat);
      wall.castShadow = enableShadows;
      wall.receiveShadow = true;
      this.scene.add(wall);
    }

    // Glowing highway light strip along barrier tops (neon city / night visibility)
    if (track.id === 'neon-city' || track.id === 'mountain-touge') {
      const pts = track.spline.points;
      const stripMat = new THREE.MeshBasicMaterial({
        color: track.id === 'neon-city' ? 0x00e5ff : 0xf59e0b,
      });
      for (let i = 0; i < pts.length; i += 6) {
        const p = pts[i];
        const norm = track.spline.normals[i];
        const prog = track.spline.arcLengths[i] / (track.spline.totalLength || 1);
        const y = getTrackElevation(track.id, prog) + 2.2;
        for (const side of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 2.2), stripMat);
          post.position.set(
            (p.x + norm.x * side * (hw + 32)) * WORLD_SCALE,
            y,
            (p.y + norm.y * side * (hw + 32)) * WORLD_SCALE
          );
          this.scene.add(post);
        }
      }
    }

    // Start/Finish checkered line + steel truss bridge gantry
    const p0 = track.spline.points[0];
    const t0 = track.spline.tangents[0];
    const startAngle = Math.atan2(t0.y, t0.x);
    const startY = getTrackElevation(track.id, 0);
    const startGroup = new THREE.Group();
    startGroup.position.set(p0.x * WORLD_SCALE, startY, p0.y * WORLD_SCALE);
    startGroup.rotation.y = -startAngle;

    const spanW = hw * 2 * WORLD_SCALE;
    const checkerStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(spanW, 3.6),
      new THREE.MeshStandardMaterial({ map: createCheckerTexture(), roughness: 0.78 })
    );
    checkerStrip.rotation.x = -Math.PI / 2;
    checkerStrip.rotation.z = Math.PI / 2;
    checkerStrip.position.y = 0.08;
    startGroup.add(checkerStrip);

    const trussMat = new THREE.MeshStandardMaterial({ color: 0x262f3d, metalness: 0.75, roughness: 0.35 });
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.4, 11, 1.4), trussMat);
      col.position.set(0, 5.5, side * (spanW * 0.5 + 4.4));
      col.castShadow = enableShadows;
      startGroup.add(col);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.6, spanW + 10.2), trussMat);
    bridge.position.set(0, 10.6, 0);
    startGroup.add(bridge);

    const bannerMat = new THREE.MeshBasicMaterial({ color: track.id === 'neon-city' ? 0xff3b6b : 0xf59e0b });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.7, spanW * 0.76), bannerMat);
    banner.position.set(0, 10.6, 0);
    startGroup.add(banner);
    this.scene.add(startGroup);

    // Periodic highway overhead light gantries every ~15% of track
    const pts = track.spline.points;
    for (let g = 1; g < 6; g++) {
      const idx = Math.floor((g / 6) * pts.length);
      const pg = pts[idx];
      const tg = track.spline.tangents[idx];
      const prog = track.spline.arcLengths[idx] / (track.spline.totalLength || 1);
      const gg = new THREE.Group();
      gg.position.set(pg.x * WORLD_SCALE, getTrackElevation(track.id, prog), pg.y * WORLD_SCALE);
      gg.rotation.y = -Math.atan2(tg.y, tg.x);
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.8, 9.6, 0.8), trussMat);
        post.position.set(0, 4.8, side * (spanW * 0.5 + 4.8));
        gg.add(post);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, spanW + 10.4), trussMat);
      beam.position.set(0, 9.4, 0);
      gg.add(beam);
      const glowStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.96, 0.25, spanW * 0.8),
        new THREE.MeshBasicMaterial({ color: track.id === 'neon-city' ? (g % 2 === 0 ? 0x00e5ff : 0xff3b6b) : 0xffe8a3 })
      );
      glowStrip.position.set(0, 9.0, 0);
      gg.add(glowStrip);
      this.scene.add(gg);
    }

    // 3D Biome Scenery props placed around track, grounded firmly into ocean/ground
    const buildingMat = new THREE.MeshStandardMaterial({
      map: createBuildingTexture(track.id === 'neon-city'),
      roughness: 0.55,
      metalness: 0.35,
    });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.92 });
    const palmLeafMat = new THREE.MeshStandardMaterial({ color: 0x1f7a3f, roughness: 0.72, side: THREE.DoubleSide });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x1b4731, roughness: 0.85 });
    const mesaMat = new THREE.MeshStandardMaterial({ color: 0x994225, roughness: 0.92 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6c7582, roughness: 0.9 });
    const sandIslandMat = new THREE.MeshStandardMaterial({ color: 0xd4b97c, roughness: 0.92 });
    const grassCapMat = new THREE.MeshStandardMaterial({ color: 0x3f7d43, roughness: 0.88 });
    const cactusMat = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.88 });
    const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const groundFloorY = -5.5;

    for (const prop of track.props) {
      const proj = projectPointToSpline(track.spline, prop.x, prop.y);
      const baseY = getTrackElevation(track.id, proj.progress) - 2.0;
      const px = prop.x * WORLD_SCALE;
      const pz = prop.y * WORLD_SCALE;

      if (prop.kind === 'building') {
        const w = 10 + (prop.size % 10);
        const d = 10 + ((prop.size * 3) % 10);
        const topY = baseY + 24 + (prop.size % 28) * 1.9;
        const h = Math.max(12, topY - groundFloorY);
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), buildingMat);
        b.position.set(px, groundFloorY + h * 0.5, pz);
        b.rotation.y = prop.rotation;
        this.scene.add(b);
      } else if (prop.kind === 'palm') {
        // Sandy/grassy coastal island mound reaching solidly into ocean plane
        const moundH = Math.max(2.0, baseY + 0.6 - groundFloorY);
        const moundR = 4.6 + (prop.size % 4);
        if (isCoastal) {
          const sand = new THREE.Mesh(
            new THREE.CylinderGeometry(moundR * 0.78, moundR * 1.25, moundH, 9),
            sandIslandMat
          );
          sand.position.set(px, groundFloorY + moundH * 0.5, pz);
          sand.receiveShadow = true;
          this.scene.add(sand);
          const cap = new THREE.Mesh(
            new THREE.CylinderGeometry(moundR * 0.55, moundR * 0.76, 0.7, 9),
            grassCapMat
          );
          cap.position.set(px, groundFloorY + moundH + 0.1, pz);
          this.scene.add(cap);
        } else {
          const base = new THREE.Mesh(
            new THREE.CylinderGeometry(1.8, 3.2, moundH, 7),
            skirtColor === 0xb5693c ? mesaMat : rockMat
          );
          base.position.set(px, groundFloorY + moundH * 0.5, pz);
          this.scene.add(base);
        }

        const palm = new THREE.Group();
        palm.position.set(px, baseY + 0.2, pz);
        const h = 8.5 + (prop.size % 6);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.52, h, 7), trunkMat);
        trunk.position.y = h * 0.5;
        palm.add(trunk);

        // Two-tier drooping palm fronds for fuller, realistic silhouette
        for (let f = 0; f < 7; f++) {
          const frond = new THREE.Group();
          frond.position.y = h;
          frond.rotation.y = (f * Math.PI * 2) / 7 + prop.rotation;
          const seg1 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 2.8), palmLeafMat);
          seg1.position.set(0, 0.18, 1.3);
          seg1.rotation.x = -0.18;
          frond.add(seg1);
          const seg2 = new THREE.Mesh(new THREE.ConeGeometry(0.46, 2.5, 4), palmLeafMat);
          seg2.position.set(0, -0.35, 3.6);
          seg2.rotation.x = Math.PI * 0.62;
          frond.add(seg2);
          palm.add(frond);
        }
        for (let f = 0; f < 5; f++) {
          const frond = new THREE.Mesh(new THREE.ConeGeometry(0.65, 3.2, 4), palmLeafMat);
          frond.position.y = h - 0.1;
          frond.rotation.order = 'YXZ';
          frond.rotation.y = (f * Math.PI * 2) / 5 + prop.rotation + 0.35;
          frond.rotation.x = 1.02;
          frond.translateY(1.6);
          palm.add(frond);
        }
        this.scene.add(palm);
      } else if (prop.kind === 'pine') {
        const supportH = Math.max(1.5, baseY + 0.4 - groundFloorY);
        const mound = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.4, supportH, 7), new THREE.MeshStandardMaterial({ color: 0x243b2c, roughness: 0.92 }));
        mound.position.set(px, groundFloorY + supportH * 0.5, pz);
        this.scene.add(mound);
        const pine = new THREE.Group();
        pine.position.set(px, baseY, pz);
        const h = 10 + (prop.size % 7);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 3, 6), trunkMat);
        trunk.position.y = 1.5;
        pine.add(trunk);
        for (let l = 0; l < 3; l++) {
          const cone = new THREE.Mesh(new THREE.ConeGeometry(4.2 - l * 1.1, h * 0.45, 7), pineMat);
          cone.position.y = 4.2 + l * (h * 0.25);
          pine.add(cone);
        }
        this.scene.add(pine);
      } else if (prop.kind === 'mesa') {
        const topY = baseY + 14 + (prop.size % 18);
        const h = Math.max(10, topY - groundFloorY);
        const r = 8 + (prop.size % 10);
        const mesa = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.65, r * 1.18, h, 7), mesaMat);
        mesa.position.set(px, groundFloorY + h * 0.5, pz);
        mesa.rotation.y = prop.rotation;
        this.scene.add(mesa);
      } else if (prop.kind === 'cactus') {
        const moundH = Math.max(1.2, baseY + 0.3 - groundFloorY);
        const mound = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.4, moundH, 7), mesaMat);
        mound.position.set(px, groundFloorY + moundH * 0.5, pz);
        this.scene.add(mound);
        const c = new THREE.Group();
        c.position.set(px, baseY, pz);
        c.rotation.y = prop.rotation;
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 4.6, 8), cactusMat);
        body.position.y = 2.3;
        c.add(body);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 2.0, 7), cactusMat);
        arm.position.set(0.85, 2.7, 0);
        arm.rotation.z = -0.3;
        c.add(arm);
        this.scene.add(c);
      } else if (prop.kind === 'lamp') {
        const topY = baseY + 8.5;
        const h = Math.max(6, topY - groundFloorY);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, h, 6), trussMat);
        pole.position.set(px, groundFloorY + h * 0.5, pz);
        this.scene.add(pole);
        const head = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.28, 0.45), lampGlowMat);
        head.position.set(px, topY, pz);
        this.scene.add(head);
      } else if (prop.kind === 'rock') {
        const rSize = prop.size * 0.14;
        const moundH = Math.max(1.6, baseY + 0.5 - groundFloorY);
        const mound = new THREE.Mesh(
          new THREE.CylinderGeometry(rSize * 1.15, rSize * 1.65, moundH, 8),
          isCoastal ? sandIslandMat : rockMat
        );
        mound.position.set(px, groundFloorY + moundH * 0.5, pz);
        this.scene.add(mound);
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rSize, 0), rockMat);
        rock.position.set(px, baseY + rSize * 0.55, pz);
        rock.scale.set(1.2, 0.72, 1.0);
        this.scene.add(rock);
      }
    }
  }

  private getOrCreateCarRig(car: CarEntityRender): CarMeshRig {
    let rig = this.carRigs.get(car.id);
    if (!rig) {
      rig = buildCarMesh3D(car.selectionId, car.colorIndex, getSettings().graphicsQuality === 'high');
      this.carRigs.set(car.id, rig);
      this.scene.add(rig.root);
    }
    return rig;
  }

  public render(args: Car3DRenderArgs): void {
    const { ctx2d, width, height, track, cars, localCarId, lapsTotal, raceTime, callouts, shakeAmount, dt, shockwaveMap } = args;
    const settings = getSettings();
    resizeThreeRenderer(this.renderer, this.camera, width, height, settings.graphicsQuality);

    this.wheelSpin += dt;

    let localRig: CarMeshRig | null = null;
    let localCar: CarEntityRender | undefined;
    let localElev = 0;

    for (const car of cars) {
      const rig = this.getOrCreateCarRig(car);
      const proj = projectPointToSpline(track.spline, car.x, car.y);
      const elev = getTrackElevation(track.id, proj.progress);
      const wx = car.x * WORLD_SCALE;
      const wz = car.y * WORLD_SCALE;

      rig.root.position.set(wx, elev, wz);
      rig.root.rotation.y = -car.angle;

      // Dynamic suspension body roll / squat / nose pitch
      const targetRoll = car.steerVisual * Math.min(1, Math.abs(car.speed) / 360) * 0.085;
      rig.bodyGroup.rotation.x += (targetRoll - rig.bodyGroup.rotation.x) * Math.min(1, dt * 10);
      const targetPitch = car.boosting ? 0.035 : car.drifting ? -0.015 : 0;
      rig.bodyGroup.rotation.z += (targetPitch - rig.bodyGroup.rotation.z) * Math.min(1, dt * 8);

      // Front steering & tire rotation
      for (const fw of rig.frontWheels) {
        fw.rotation.y = -car.steerVisual * 0.42;
      }
      const spinDelta = car.speed * 0.06 * dt;
      for (const w of rig.allWheelSpinners) {
        w.rotation.z -= spinDelta;
      }

      // Brake lights flare on braking/drift
      const brakeColor = car.drifting || car.speed < 20 ? 0xff1f3d : 0x801018;
      for (const bm of rig.brakeLights) bm.color.setHex(brakeColor);

      // Nitro flames (cyan -> blazing purple-magenta Shockwave Nitro!)
      const isShockwave = Boolean(shockwaveMap.get(car.id));
      for (let i = 0; i < rig.nitroFlames.length; i++) {
        const f = rig.nitroFlames[i];
        const inner = rig.nitroInnerFlames[i];
        f.visible = car.boosting;
        inner.visible = car.boosting;
        if (car.boosting) {
          const mat = f.material as THREE.MeshBasicMaterial;
          mat.color.setHex(isShockwave ? 0xd946ef : 0x38bdf8);
          const sc = isShockwave ? 1.45 + Math.random() * 0.45 : 0.95 + Math.random() * 0.3;
          f.scale.set(1 + (isShockwave ? 0.35 : 0), sc, 1 + (isShockwave ? 0.35 : 0));
          inner.scale.setScalar(0.9 + Math.random() * 0.25);
        }
      }

      // Volumetric 3D drift tire smoke & nitro sparks
      if (car.drifting && Math.random() < 0.55) {
        const bx = wx - Math.cos(car.angle) * 2.1 + (Math.random() - 0.5) * 1.6;
        const bz = wz - Math.sin(car.angle) * 2.1 + (Math.random() - 0.5) * 1.6;
        this.particles.spawn(bx, elev + 0.4, bz, (Math.random() - 0.5) * 2.2, 1.8 + Math.random() * 1.6, (Math.random() - 0.5) * 2.2, 0xd8dee9, 0.38, 1.3, 0.55);
      }
      if (car.boosting && Math.random() < 0.5) {
        const bx = wx - Math.cos(car.angle) * 3.1;
        const bz = wz - Math.sin(car.angle) * 3.1;
        this.particles.spawn(
          bx,
          elev + 0.45,
          bz,
          -Math.cos(car.angle) * 4,
          0.6,
          -Math.sin(car.angle) * 4,
          isShockwave ? 0xe879f9 : 0x38bdf8,
          0.26,
          0.02,
          0.28
        );
      }

      if (car.id === localCarId) {
        localRig = rig;
        localCar = car;
        localElev = elev;
      }
    }

    this.particles.update(dt);

    // Asphalt-style dynamic chase / close / hood camera
    if (localCar && localRig) {
      const fx = Math.cos(localCar.angle);
      const fz = Math.sin(localCar.angle);
      const rx = -fz;
      const rz = fx;
      const wx = localCar.x * WORLD_SCALE;
      const wz = localCar.y * WORLD_SCALE;

      let back = 11.2;
      let up = 4.35;
      let lookAhead = 14;
      let lookUp = 1.35;
      let driftSwing = localCar.drifting ? localCar.steerVisual * 2.2 : localCar.steerVisual * 0.7;

      if (settings.cameraMode === 'close') {
        back = 7.4;
        up = 2.65;
        lookAhead = 16;
        lookUp = 1.1;
      } else if (settings.cameraMode === 'hood') {
        back = -1.2;
        up = 1.9;
        lookAhead = 28;
        lookUp = 1.0;
        driftSwing = 0;
      }

      const desiredPos = new THREE.Vector3(
        wx - fx * back + rx * driftSwing,
        localElev + up,
        wz - fz * back + rz * driftSwing
      );
      const desiredLook = new THREE.Vector3(
        wx + fx * lookAhead,
        localElev + lookUp,
        wz + fz * lookAhead
      );

      if (!this.camInit || settings.cameraMode === 'hood') {
        this.camPos.copy(desiredPos);
        this.camLook.copy(desiredLook);
        this.camInit = true;
      } else {
        const t = 1 - Math.exp(-8.5 * dt);
        this.camPos.lerp(desiredPos, t);
        this.camLook.lerp(desiredLook, 1 - Math.exp(-11 * dt));
      }

      // Subtle trauma camera shake
      const shake = shakeAmount * 0.85;
      this.camera.position.set(
        this.camPos.x + (Math.random() - 0.5) * shake,
        this.camPos.y + (Math.random() - 0.5) * shake,
        this.camPos.z + (Math.random() - 0.5) * shake
      );
      this.camera.lookAt(this.camLook);

      // FOV surge on nitro / shockwave!
      const isSw = Boolean(shockwaveMap.get(localCar.id));
      const baseFov = width < 640 ? 72 : 62;
      const targetFov = baseFov + Math.min(8, Math.abs(localCar.speed) / 70) + (localCar.boosting ? (isSw ? 18 : 12) : 0);
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6.5);
      this.camera.updateProjectionMatrix();

      // Keep sky dome & shadow frustum centered around player
      this.sky.skyMesh.position.copy(this.camera.position);
      this.sky.sunLight.position.set(wx + 120, localElev + 110, wz - 110);
      this.sky.sunLight.target.position.set(wx, localElev, wz);
      this.sky.sunLight.target.updateMatrixWorld();
    }

    this.renderer.render(this.scene, this.camera);

    // Draw crisp Asphalt-style 2D overlay on top transparent canvas
    this.drawOverlayHud(ctx2d, width, height, track, cars, localCar, lapsTotal, raceTime, shockwaveMap);
    callouts.render(ctx2d);
  }

  private drawOverlayHud(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    track: CarTrackDef,
    cars: CarEntityRender[],
    localCar: CarEntityRender | undefined,
    lapsTotal: number,
    raceTime: number,
    shockwaveMap: Map<string, boolean>
  ): void {
    if (!localCar) return;
    const isSw = Boolean(shockwaveMap.get(localCar.id));
    const hasTouch = Boolean(ctx.canvas?.parentElement?.classList.contains('has-touch'));
    const compact = width < 640;

    // Asphalt radial nitro speed-lines!
    if (localCar.boosting) {
      ctx.save();
      const cx = width * 0.5;
      const cy = height * 0.48;
      ctx.strokeStyle = isSw ? 'rgba(232, 121, 249, 0.36)' : 'rgba(56, 189, 248, 0.3)';
      ctx.lineWidth = isSw ? 2.6 : 1.8;
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2 + raceTime * 3;
        const r1 = Math.min(width, height) * 0.38;
        const r2 = Math.hypot(width, height) * 0.58;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Asphalt Top-Center Segmented Nitro Bar
    const nBarW = compact ? (hasTouch ? 158 : 156) : 280;
    const nBarH = compact ? (hasTouch ? 9 : 10) : 13;
    const nBarX = (width - nBarW) * 0.5;
    const nBarY = compact ? (hasTouch ? 44 : 48) : 54;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 18, 0.78)';
    ctx.strokeStyle = 'rgba(255,255,255,0.26)';
    ctx.lineWidth = 1.2;
    drawRoundRect(ctx, nBarX - 2, nBarY - 2, nBarW + 4, nBarH + 4, 6);
    ctx.fill();
    ctx.stroke();
    const fillW = (Math.max(0, Math.min(100, localCar.boostMeter)) / 100) * nBarW;
    if (fillW > 2) {
      const grad = ctx.createLinearGradient(nBarX, 0, nBarX + nBarW, 0);
      if (localCar.boostMeter >= 80 || isSw) {
        grad.addColorStop(0, '#c026d3');
        grad.addColorStop(0.5, '#e879f9');
        grad.addColorStop(1, '#ffffff');
      } else {
        grad.addColorStop(0, '#0284c7');
        grad.addColorStop(0.5, '#38bdf8');
        grad.addColorStop(1, '#fde047');
      }
      ctx.fillStyle = grad;
      drawRoundRect(ctx, nBarX, nBarY, fillW, nBarH, 4);
      ctx.fill();
    }
    const nLabel = isSw ? 'SHOCKWAVE!' : localCar.boostMeter >= 80 ? 'SHOCKWAVE READY' : 'NITRO';
    ctx.font = `800 ${compact ? 8 : 9}px "Orbitron", sans-serif`;
    const nLabelW = ctx.measureText(nLabel).width + 14;
    const nLabelH = compact ? 12 : 14;
    const nLabelY = nBarY + nBarH + 4;
    ctx.fillStyle = 'rgba(8, 12, 18, 0.76)';
    drawRoundRect(ctx, width * 0.5 - nLabelW * 0.5, nLabelY, nLabelW, nLabelH, 5);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = localCar.boostMeter >= 80 || isSw ? '#f0abfc' : '#f1f5f9';
    ctx.fillText(nLabel, width * 0.5, nLabelY + (compact ? 9 : 10));
    ctx.restore();

    // Position / Lap / Speed cluster
    const boxW = compact ? 156 : 230;
    const boxH = compact ? 64 : 88;
    const boxX = compact ? 10 : 18;
    const boxY = hasTouch ? (compact ? 74 : 58) : height - boxH - (compact ? 12 : 18);
    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 18, 0.72)';
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1.2;
    drawRoundRect(ctx, boxX, boxY, boxW, boxH, 9);
    ctx.fill();
    ctx.stroke();

    const displayLap = Math.min(lapsTotal, Math.max(1, localCar.lap));
    const kmh = Math.round(Math.abs(localCar.speed) * 0.52);

    ctx.font = `900 ${compact ? 20 : 30}px "Orbitron", sans-serif`;
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(ordinalSuffix(localCar.position), boxX + 12, boxY + (compact ? 26 : 36));
    ctx.font = `700 ${compact ? 10 : 13}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`/${cars.length}`, boxX + (compact ? 64 : 96), boxY + (compact ? 24 : 34));

    ctx.font = `700 ${compact ? 10 : 13}px "Orbitron", sans-serif`;
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`L${displayLap}/${lapsTotal}`, boxX + (compact ? 94 : 144), boxY + (compact ? 24 : 24));
    ctx.font = `600 ${compact ? 9 : 12}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(formatRaceTime(raceTime), boxX + (compact ? 12 : 144), boxY + (compact ? 52 : 42));

    ctx.font = `900 ${compact ? 18 : 26}px "Orbitron", sans-serif`;
    ctx.fillStyle = localCar.boosting ? (isSw ? '#e879f9' : '#38bdf8') : '#ffffff';
    ctx.fillText(`${kmh}`, boxX + (compact ? 72 : 12), boxY + (compact ? 52 : 73));
    ctx.font = `700 ${compact ? 9 : 11}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('KM/H', boxX + (compact ? 116 : 82), boxY + (compact ? 51 : 72));
    ctx.restore();

    // Corner Minimap
    const mapW = compact ? 92 : 142;
    const mapH = compact ? 68 : 104;
    const mx = width - mapW - (compact ? 10 : 16);
    const my = hasTouch ? (compact ? 74 : 58) : height - mapH - (compact ? 12 : 18);
    const pad = compact ? 9 : 13;
    const spanX = Math.max(1, track.spline.maxX - track.spline.minX);
    const spanY = Math.max(1, track.spline.maxY - track.spline.minY);
    const scale = Math.min((mapW - pad * 2) / spanX, (mapH - pad * 2) / spanY);
    const cx = (track.spline.minX + track.spline.maxX) / 2;
    const cy = (track.spline.minY + track.spline.maxY) / 2;

    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 18, 0.72)';
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.2;
    drawRoundRect(ctx, mx, my, mapW, mapH, 8);
    ctx.fill();
    ctx.stroke();

    const toMX = (wx: number) => mx + mapW / 2 + (wx - cx) * scale;
    const toMY = (wy: number) => my + mapH / 2 + (wy - cy) * scale;
    ctx.beginPath();
    track.spline.points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(toMX(p.x), toMY(p.y));
      else ctx.lineTo(toMX(p.x), toMY(p.y));
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(220,230,242,0.42)';
    ctx.lineWidth = compact ? 3.5 : 5;
    ctx.stroke();

    for (const c of cars) {
      const isLocal = c.id === localCar.id;
      const liv = CAR_LIVERIES[c.colorIndex % CAR_LIVERIES.length];
      ctx.fillStyle = isLocal ? '#fbbf24' : liv[0];
      ctx.beginPath();
      ctx.arc(toMX(c.x), toMY(c.y), isLocal ? (compact ? 4 : 5) : 3, 0, Math.PI * 2);
      ctx.fill();
      if (isLocal) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  public dispose(): void {
    disposeThreeContext(this.renderer, this.scene);
    this.carRigs.clear();
  }
}
