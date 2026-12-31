import * as THREE from 'three';
import { drawRoundRect, FloatingTextManager, formatRaceTime, ordinalSuffix } from '../../engine/canvasUtils';
import { getSettings } from '../../engine/settings';
import {
  createSkyAndEnvironment,
  createThreeRenderer,
  createWaterTexture,
  disposeThreeContext,
  ParticlePool3D,
  resizeThreeRenderer,
  type SkySetup,
} from '../../engine/threeUtils';
import { getJetAltitude } from '../car-race/elevation';
import { projectPointToSpline } from '../spline';
import { buildJetMesh3D, type JetMeshRig } from './jetMesh';
import type { JetRenderEntity, KillFeedItem, PickupRender, ProjectileRender } from './renderer';
import type { JetTrackDef } from './tracks';

const WORLD_SCALE = 0.16;

interface Jet3DRenderArgs {
  ctx2d: CanvasRenderingContext2D;
  width: number;
  height: number;
  track: JetTrackDef;
  jets: JetRenderEntity[];
  projectiles: ProjectileRender[];
  pickups: PickupRender[];
  localJetId: string;
  lapsTotal: number;
  raceTime: number;
  lightningFlash: number;
  gateIndices: number[];
  killFeed: KillFeedItem[];
  callouts: FloatingTextManager;
  shakeAmount: number;
  dt: number;
}

export class JetRaceRenderer3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sky: SkySetup;
  private jetRigs = new Map<string, JetMeshRig>();
  private gateMeshes: THREE.Group[] = [];
  private pickupMeshes = new Map<string, THREE.Mesh>();
  private projMeshes = new Map<string, THREE.Mesh>();
  private particles: ParticlePool3D;
  private track: JetTrackDef;
  private gateIndices: number[];
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camInit = false;
  private prevHpMap = new Map<string, number>();

  private constructor(renderer: THREE.WebGLRenderer, track: JetTrackDef, gateIndices: number[]) {
    this.renderer = renderer;
    this.track = track;
    this.gateIndices = gateIndices;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.5, 5000);

    const high = getSettings().graphicsQuality === 'high';
    this.sky = createSkyAndEnvironment(renderer, this.scene, track.id, high);

    this.particles = new ParticlePool3D(220);
    this.scene.add(this.particles.mesh);

    this.buildWorld(track, gateIndices);
  }

  public static tryCreate(
    canvas: HTMLCanvasElement,
    track: JetTrackDef,
    gateIndices: number[]
  ): JetRaceRenderer3D | null {
    const renderer = createThreeRenderer(canvas, getSettings().graphicsQuality);
    if (!renderer) return null;
    return new JetRaceRenderer3D(renderer, track, gateIndices);
  }

  private getPoint3D(x: number, y: number): { wx: number; wy: number; wz: number; prog: number } {
    const proj = projectPointToSpline(this.track.spline, x, y);
    const wy = getJetAltitude(this.track.id, proj.progress);
    return { wx: x * WORLD_SCALE, wy, wz: y * WORLD_SCALE, prog: proj.progress };
  }

  private buildWorld(track: JetTrackDef, gateIndices: number[]): void {
    // Ocean / Storm Floor / Orbital Atmosphere plane below flight corridor
    const seaGeo = new THREE.PlaneGeometry(5200, 5200);
    seaGeo.rotateX(-Math.PI / 2);
    const isSea = track.id === 'archipelago';
    const seaTex = isSea ? createWaterTexture() : null;
    if (seaTex) {
      seaTex.repeat.set(64, 64);
    }
    const seaColor = isSea ? 0xffffff : track.id === 'storm-valley' ? 0x16202c : 0x081326;
    const seaMat = new THREE.MeshStandardMaterial({
      color: seaColor,
      map: seaTex,
      roughness: isSea ? 0.48 : 0.72,
      metalness: isSea ? 0.15 : 0.12,
    });
    const sea = new THREE.Mesh(seaGeo, seaMat);
    sea.position.y = 0;
    this.scene.add(sea);

    // Subtle 3D flight path ribbon guide dots
    const guideMat = new THREE.MeshBasicMaterial({
      color: track.id === 'orbital-canyon' ? 0xff3b6b : 0x38bdf8,
      transparent: true,
      opacity: 0.35,
    });
    for (let i = 0; i < track.spline.points.length; i += 4) {
      const p = track.spline.points[i];
      const prog = track.spline.arcLengths[i] / (track.spline.totalLength || 1);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.6, 6, 5), guideMat);
      dot.position.set(p.x * WORLD_SCALE, getJetAltitude(track.id, prog) - 4, p.y * WORLD_SCALE);
      this.scene.add(dot);
    }

    // 3D Biome landmarks: volcanic islands, snow-capped peaks, orbital monoliths, volumetric clouds
    const cloudMat = new THREE.MeshStandardMaterial({
      color: track.id === 'storm-valley' ? 0x475569 : 0xfde8d7,
      roughness: 0.95,
      transparent: true,
      opacity: track.id === 'storm-valley' ? 0.52 : 0.42,
    });
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xd4b97c, roughness: 0.9 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x26633d, roughness: 0.85 });
    const peakMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.32 });

    for (const lm of track.landmarks) {
      const lx = lm.x * WORLD_SCALE;
      const lz = lm.y * WORLD_SCALE;
      const r = lm.radius * WORLD_SCALE;

      if (lm.kind === 'cloud') {
        const cluster = new THREE.Group();
        const cy = 22 + ((lm.x * lm.y) % 55 + 55) % 55;
        cluster.position.set(lx, cy, lz);
        for (let i = 0; i < 4; i++) {
          const puff = new THREE.Mesh(
            new THREE.DodecahedronGeometry(r * (0.45 + (i % 2) * 0.25), 1),
            cloudMat
          );
          puff.position.set((i - 1.5) * r * 0.45, (i % 2) * 3, (i % 3 - 1) * r * 0.25);
          puff.scale.set(1.5, 0.55, 1.2);
          cluster.add(puff);
        }
        this.scene.add(cluster);
      } else if (lm.kind === 'island') {
        const beach = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r * 1.15, 2.5, 10), sandMat);
        beach.position.set(lx, 1.0, lz);
        this.scene.add(beach);
        const ridge = new THREE.Mesh(new THREE.ConeGeometry(r * 0.7, 16 + r * 0.8, 9), greenMat);
        ridge.position.set(lx, 9 + r * 0.4, lz);
        this.scene.add(ridge);
      } else if (lm.kind === 'peak') {
        const h = 58 + r * 2.1;
        const mtn = new THREE.Mesh(new THREE.ConeGeometry(r * 1.4, h, 7), peakMat);
        mtn.position.set(lx, h * 0.5, lz);
        this.scene.add(mtn);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.48, h * 0.34, 7), snowMat);
        cap.position.set(lx, h * 0.84, lz);
        this.scene.add(cap);
      } else if (lm.kind === 'pylon') {
        const h = 95 + r * 1.5;
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(r * 0.45, h, r * 0.45), pylonMat);
        pillar.position.set(lx, h * 0.5, lz);
        this.scene.add(pillar);
        const beacon = new THREE.Mesh(
          new THREE.SphereGeometry(1.4, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0xff3b6b })
        );
        beacon.position.set(lx, h + 1.5, lz);
        this.scene.add(beacon);
      }
    }

    // Giant Glowing 3D Aerospace Checkpoint Gate Rings!
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.82, roughness: 0.3 });
    gateIndices.forEach((splineIdx, gIdx) => {
      const pt = track.spline.points[splineIdx];
      const tang = track.spline.tangents[splineIdx];
      const prog = track.spline.arcLengths[splineIdx] / (track.spline.totalLength || 1);
      const gy = getJetAltitude(track.id, prog);

      const group = new THREE.Group();
      group.position.set(pt.x * WORLD_SCALE, gy, pt.y * WORLD_SCALE);
      group.rotation.y = -Math.atan2(tang.y, tang.x);

      const ringColor = gIdx === 0 ? 0x10b981 : 0x38bdf8;
      const ringMat = new THREE.MeshBasicMaterial({ color: ringColor });
      const torus = new THREE.Mesh(new THREE.TorusGeometry(15.5, 1.15, 10, 32), ringMat);
      torus.rotation.y = Math.PI / 2;
      group.add(torus);

      const outerFrame = new THREE.Mesh(new THREE.TorusGeometry(17.4, 0.55, 8, 24), steelMat);
      outerFrame.rotation.y = Math.PI / 2;
      group.add(outerFrame);

      this.gateMeshes.push(group);
      this.scene.add(group);
    });
  }

  private getOrCreateJetRig(jet: JetRenderEntity): JetMeshRig {
    let rig = this.jetRigs.get(jet.id);
    if (!rig) {
      rig = buildJetMesh3D(jet.selectionId, jet.colorIndex, getSettings().graphicsQuality === 'high');
      this.jetRigs.set(jet.id, rig);
      this.scene.add(rig.root);
    }
    return rig;
  }

  public render(args: Jet3DRenderArgs): void {
    const {
      ctx2d,
      width,
      height,
      track,
      jets,
      projectiles,
      pickups,
      localJetId,
      lapsTotal,
      raceTime,
      lightningFlash,
      killFeed,
      callouts,
      shakeAmount,
      dt,
    } = args;

    const settings = getSettings();
    resizeThreeRenderer(this.renderer, this.camera, width, height, settings.graphicsQuality);

    // Storm lightning directional illumination
    this.sky.sunLight.intensity =
      track.id === 'storm-valley' ? 1.7 + lightningFlash * 4.5 : this.sky.sunLight.intensity;

    const localJet = jets.find((j) => j.id === localJetId) || jets[0];

    // Highlight next gate ring for local pilot
    this.gateMeshes.forEach((gm, gIdx) => {
      const torus = gm.children[0] as THREE.Mesh;
      const mat = torus.material as THREE.MeshBasicMaterial;
      const isNext = localJet && gIdx === localJet.nextGate % this.gateMeshes.length;
      if (gIdx === 0) mat.color.setHex(0x10b981);
      else if (isNext) mat.color.setHex(0xfbbf24);
      else mat.color.setHex(track.id === 'orbital-canyon' ? 0xff3b6b : 0x38bdf8);
      const pulse = isNext ? 1.0 + Math.sin(raceTime * 6) * 0.05 : 1.0;
      gm.scale.setScalar(pulse);
    });

    // Update Pickups
    const activePickupIds = new Set<string>();
    for (const pk of pickups) {
      activePickupIds.add(pk.id);
      let mesh = this.pickupMeshes.get(pk.id);
      if (!mesh) {
        const col = pk.kind === 'ammo' ? 0xf43f5e : pk.kind === 'boost' ? 0x38bdf8 : 0x10b981;
        mesh = new THREE.Mesh(
          new THREE.OctahedronGeometry(2.6, 0),
          new THREE.MeshBasicMaterial({ color: col })
        );
        this.pickupMeshes.set(pk.id, mesh);
        this.scene.add(mesh);
      }
      mesh.visible = pk.active;
      if (pk.active) {
        const p3 = this.getPoint3D(pk.x, pk.y);
        mesh.position.set(p3.wx, p3.wy + Math.sin(raceTime * 3.5 + p3.wx) * 1.4, p3.wz);
        mesh.rotation.y += dt * 2.2;
      }
    }

    // Update Projectiles
    const seenProj = new Set<string>();
    for (const pr of projectiles) {
      seenProj.add(pr.id);
      let mesh = this.projMeshes.get(pr.id);
      if (!mesh) {
        const geo =
          pr.kind === 'cannon'
            ? new THREE.BoxGeometry(3.6, 0.35, 0.35)
            : new THREE.ConeGeometry(0.6, 3.2, 8);
        if (pr.kind === 'missile') geo.rotateZ(-Math.PI / 2);
        const mat = new THREE.MeshBasicMaterial({
          color: pr.kind === 'cannon' ? 0xfef08a : 0xff4d6d,
        });
        mesh = new THREE.Mesh(geo, mat);
        this.projMeshes.set(pr.id, mesh);
        this.scene.add(mesh);
      }
      const p3 = this.getPoint3D(pr.x, pr.y);
      mesh.position.set(p3.wx, p3.wy, p3.wz);
      mesh.rotation.y = -pr.angle;
      if (pr.kind === 'missile' && Math.random() < 0.75) {
        this.particles.spawn(p3.wx, p3.wy, p3.wz, 0, 0.4, 0, 0xd8dee9, 0.9, 2.2, 0.45);
      }
    }
    for (const [id, mesh] of this.projMeshes) {
      if (!seenProj.has(id)) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        this.projMeshes.delete(id);
      }
    }

    // Update Jets & Detect Destroy Explosions
    let localPos3 = new THREE.Vector3();
    for (const jet of jets) {
      const rig = this.getOrCreateJetRig(jet);
      const prevHp = this.prevHpMap.get(jet.id) ?? jet.hp;
      this.prevHpMap.set(jet.id, jet.hp);

      if (jet.respawnTimer > 0) {
        rig.root.visible = false;
        if (prevHp > 0 && jet.hp <= 0) {
          const p3 = this.getPoint3D(jet.x, jet.y);
          for (let e = 0; e < 24; e++) {
            this.particles.spawn(
              p3.wx,
              p3.wy,
              p3.wz,
              (Math.random() - 0.5) * 28,
              (Math.random() - 0.5) * 20,
              (Math.random() - 0.5) * 28,
              e % 2 === 0 ? 0xf97316 : 0xfde047,
              1.8,
              0.2,
              0.65
            );
          }
        }
        continue;
      }

      rig.root.visible = true;
      const p3 = this.getPoint3D(jet.x, jet.y);
      rig.root.position.set(p3.wx, p3.wy, p3.wz);
      rig.root.rotation.y = -jet.angle;

      // Dynamic banking roll + axial 360° barrel roll!
      const rollAngle = jet.rolling
        ? jet.rollTimer * Math.PI * 6.2
        : jet.bank * 0.92;
      rig.airframe.rotation.x = rollAngle;

      // Gentle pitch angle matching spline climb/dive
      const pAhead = getJetAltitude(track.id, p3.prog + 0.015);
      rig.airframe.rotation.z = Math.max(-0.35, Math.min(0.35, (pAhead - p3.wy) * 0.04));

      // Shield bubble on barrel roll or spawn protection
      rig.shieldSphere.visible = jet.rolling || jet.spawnShield > 0;
      if (rig.shieldSphere.visible) {
        (rig.shieldSphere.material as THREE.MeshBasicMaterial).color.setHex(jet.rolling ? 0x38bdf8 : 0x10b981);
        rig.shieldSphere.rotation.y += dt * 3;
      }

      // Afterburners scale up brightly on boost!
      for (let i = 0; i < rig.afterburners.length; i++) {
        const ab = rig.afterburners[i];
        const core = rig.burnerCores[i];
        const mat = ab.material as THREE.MeshBasicMaterial;
        mat.color.setHex(jet.boosting ? 0x38bdf8 : 0xf59e0b);
        const fl = (jet.boosting ? 1.75 : 0.85) + Math.random() * 0.3;
        ab.scale.set(1, fl, 1);
        core.scale.set(1, fl * 0.85, 1);
      }

      // Low-HP damage smoke plume
      if (jet.hp < jet.maxHp * 0.42 && Math.random() < 0.65) {
        this.particles.spawn(p3.wx, p3.wy, p3.wz, (Math.random() - 0.5) * 4, 1.5, (Math.random() - 0.5) * 4, 0x334155, 1.2, 3.2, 0.7);
      }

      if (jet.id === localJetId) {
        localPos3.set(p3.wx, p3.wy, p3.wz);
      }
    }

    this.particles.update(dt);

    // Ace-Combat Chase / Close / Cockpit Camera
    if (localJet) {
      const fx = Math.cos(localJet.angle);
      const fz = Math.sin(localJet.angle);
      const rx = -fz;
      const rz = fx;
      let back = 18.5;
      let up = 5.4;
      let lookAhead = 38;
      if (settings.cameraMode === 'close') {
        back = 12.2;
        up = 3.2;
        lookAhead = 44;
      } else if (settings.cameraMode === 'hood') {
        back = -2.4;
        up = 1.4;
        lookAhead = 68;
      }

      const desiredPos = new THREE.Vector3(
        localPos3.x - fx * back + rx * localJet.bank * 2.5,
        localPos3.y + up,
        localPos3.z - fz * back + rz * localJet.bank * 2.5
      );
      const desiredLook = new THREE.Vector3(
        localPos3.x + fx * lookAhead,
        localPos3.y + 0.5,
        localPos3.z + fz * lookAhead
      );

      if (!this.camInit || settings.cameraMode === 'hood') {
        this.camPos.copy(desiredPos);
        this.camLook.copy(desiredLook);
        this.camInit = true;
      } else {
        this.camPos.lerp(desiredPos, 1 - Math.exp(-8 * dt));
        this.camLook.lerp(desiredLook, 1 - Math.exp(-10 * dt));
      }

      const shake = shakeAmount * 1.1;
      this.camera.position.set(
        this.camPos.x + (Math.random() - 0.5) * shake,
        this.camPos.y + (Math.random() - 0.5) * shake,
        this.camPos.z + (Math.random() - 0.5) * shake
      );
      this.camera.lookAt(this.camLook);

      const baseFov = width < 640 ? 74 : 62;
      const targetFov = baseFov + (localJet.boosting ? 18 : 0);
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();

      this.sky.skyMesh.position.copy(this.camera.position);
      this.sky.sunLight.position.set(localPos3.x + 140, localPos3.y + 120, localPos3.z - 120);
      this.sky.sunLight.target.position.copy(localPos3);
      this.sky.sunLight.target.updateMatrixWorld();
    }

    this.renderer.render(this.scene, this.camera);

    // Draw crisp Ace-Combat 2D Fighter HUD & 3D-projected target-lock brackets!
    this.drawHudOverlay(ctx2d, width, height, jets, localJet, lapsTotal, raceTime, killFeed);
    callouts.render(ctx2d);
  }

  private drawHudOverlay(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    jets: JetRenderEntity[],
    localJet: JetRenderEntity | undefined,
    lapsTotal: number,
    raceTime: number,
    killFeed: KillFeedItem[]
  ): void {
    if (!localJet) return;
    const compact = width < 640;
    const hasTouch = Boolean(ctx.canvas?.parentElement?.classList.contains('has-touch'));

    // Subtle Center Fighter Reticle & Bank Horizon
    ctx.save();
    const cx = width * 0.5;
    const cy = height * 0.48;
    ctx.translate(cx, cy);
    ctx.rotate(-localJet.bank * 0.35);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-42, 0);
    ctx.lineTo(-14, 0);
    ctx.moveTo(14, 0);
    ctx.lineTo(42, 0);
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Ace-Combat 3D Next-Gate Waypoint Indicator (on-screen diamond or off-screen edge chevron)
    if (this.gateIndices.length > 0) {
      const gIdx = ((localJet.nextGate % this.gateIndices.length) + this.gateIndices.length) % this.gateIndices.length;
      const splineIdx = this.gateIndices[gIdx];
      const gp = this.track.spline.points[splineIdx];
      const gProg = this.track.spline.arcLengths[splineIdx] / (this.track.spline.totalLength || 1);
      const gx = gp.x * WORLD_SCALE;
      const gy = getJetAltitude(this.track.id, gProg);
      const gz = gp.y * WORLD_SCALE;
      const distGateM = Math.round(Math.hypot(gp.x - localJet.x, gp.y - localJet.y) * 0.8);

      const gateColor = gIdx === 0 ? '#10b981' : '#fbbf24';
      const gateWorld = new THREE.Vector3(gx, gy, gz);
      const gateNdc = gateWorld.clone().project(this.camera);
      const gateLocal = gateWorld.clone().applyMatrix4(this.camera.matrixWorldInverse);

      const padX = compact ? 26 : 36;
      const padTop = hasTouch ? (compact ? 132 : 140) : compact ? 64 : 74;
      const padBot = hasTouch ? (compact ? 132 : 120) : compact ? 100 : 124;
      const inFront = gateLocal.z < 0;
      const rawSx = (gateNdc.x * 0.5 + 0.5) * width;
      const rawSy = (-gateNdc.y * 0.5 + 0.5) * height;
      const onScreen =
        inFront &&
        rawSx >= padX &&
        rawSx <= width - padX &&
        rawSy >= padTop &&
        rawSy <= height - padBot;

      ctx.save();
      if (onScreen) {
        const d = compact ? 12 : 15;
        ctx.strokeStyle = gateColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rawSx, rawSy - d);
        ctx.lineTo(rawSx + d, rawSy);
        ctx.lineTo(rawSx, rawSy + d);
        ctx.lineTo(rawSx - d, rawSy);
        ctx.closePath();
        ctx.stroke();

        ctx.font = '800 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = gateColor;
        ctx.fillText(`GATE ${distGateM}M`, rawSx, rawSy - d - 6);
      } else {
        // Off-screen directional chevron pinned inside safe viewport border
        const dirAngle = Math.atan2(-gateLocal.y, gateLocal.x);
        const rx = width * 0.5 - padX;
        const ry = (height - padTop - padBot) * 0.5;
        const cyCenter = padTop + ry;
        const cosA = Math.cos(dirAngle);
        const sinA = Math.sin(dirAngle);
        const tEdge = Math.min(
          Math.abs(cosA) > 0.001 ? rx / Math.abs(cosA) : 9999,
          Math.abs(sinA) > 0.001 ? ry / Math.abs(sinA) : 9999
        );
        const ax = width * 0.5 + cosA * tEdge;
        const ay = cyCenter + sinA * tEdge;

        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(dirAngle);
        ctx.fillStyle = gateColor;
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-8, -8);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-8, 8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        const labelText = `GATE ${distGateM}M`;
        ctx.font = '800 9px "JetBrains Mono", monospace';
        const lw = ctx.measureText(labelText).width + 8;
        const lx = Math.max(lw * 0.5 + 4, Math.min(width - lw * 0.5 - 4, ax - cosA * 28));
        const ly = Math.max(padTop + 10, Math.min(height - padBot - 6, ay - sinA * 22));
        ctx.fillStyle = 'rgba(8, 12, 18, 0.78)';
        drawRoundRect(ctx, lx - lw * 0.5, ly - 9, lw, 14, 4);
        ctx.fill();
        ctx.fillStyle = gateColor;
        ctx.textAlign = 'center';
        ctx.fillText(labelText, lx, ly + 1);
      }
      ctx.restore();
    }

    // Project rival 3D positions onto 2D HUD for Ace-Combat target brackets!
    const tmp = new THREE.Vector3();
    for (const j of jets) {
      if (j.id === localJet.id || j.respawnTimer > 0) continue;
      const p3 = this.getPoint3D(j.x, j.y);
      tmp.set(p3.wx, p3.wy, p3.wz).project(this.camera);
      if (tmp.z < -1 || tmp.z > 1) continue;
      const sx = (tmp.x * 0.5 + 0.5) * width;
      const sy = (-tmp.y * 0.5 + 0.5) * height;
      if (sx < 10 || sx > width - 10 || sy < 10 || sy > height - 10) continue;

      const isLockTarget = localJet.lockTargetId === j.id && localJet.lockProgress > 0.05;
      const locked = isLockTarget && localJet.lockProgress >= 0.99;
      const distM = Math.round(Math.hypot(j.x - localJet.x, j.y - localJet.y) * 0.8);
      const col = locked ? '#ef4444' : isLockTarget ? '#fbbf24' : 'rgba(56, 189, 248, 0.72)';
      const r = locked ? 26 : 20;

      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = locked ? 2.4 : 1.5;
      ctx.strokeRect(sx - r, sy - r, r * 2, r * 2);
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = col;
      ctx.fillText(locked ? `LOCK ${distM}M` : `${j.name} ${distM}M`, sx, sy - r - 6);
      ctx.restore();
    }

    // Kill / Hit feed
    if (killFeed.length > 0) {
      ctx.save();
      ctx.font = `700 ${compact ? 9 : 11}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      const feedY = hasTouch ? (compact ? 136 : 184) : compact ? 52 : 62;
      killFeed.slice(0, compact ? 2 : 4).forEach((item, idx) => {
        const alpha = Math.max(0, Math.min(1, 1 - item.age / 5.5));
        const y = feedY + idx * (compact ? 18 : 22);
        const w = ctx.measureText(item.text).width + 14;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = 'rgba(8, 12, 18, 0.78)';
        drawRoundRect(ctx, width - (compact ? 10 : 16) - w, y - 12, w, compact ? 16 : 20, 4);
        ctx.fill();
        ctx.fillStyle = item.color;
        ctx.fillText(item.text, width - (compact ? 17 : 23), y);
      });
      ctx.restore();
    }

    // Pilot HUD Card
    const boxW = compact ? 166 : 254;
    const boxH = compact ? 78 : 108;
    const boxX = compact ? 10 : 18;
    const boxY = hasTouch ? (compact ? 50 : 58) : height - boxH - (compact ? 12 : 18);

    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 18, 0.72)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.2;
    drawRoundRect(ctx, boxX, boxY, boxW, boxH, 9);
    ctx.fill();
    ctx.stroke();

    const mach = (localJet.speed / 340).toFixed(2);
    ctx.font = `900 ${compact ? 18 : 28}px "Orbitron", sans-serif`;
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(ordinalSuffix(localJet.position), boxX + 10, boxY + (compact ? 22 : 34));
    ctx.font = `700 ${compact ? 9 : 12}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`/${jets.length}  L${Math.min(lapsTotal, localJet.lap)}/${lapsTotal}  M${mach}`, boxX + (compact ? 56 : 86), boxY + (compact ? 20 : 30));

    // HP Bar
    const barX = boxX + (compact ? 32 : 44);
    const barW = boxW - (compact ? 42 : 58);
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('HP', boxX + 10, boxY + (compact ? 37 : 56));
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    drawRoundRect(ctx, barX, boxY + (compact ? 30 : 48), barW, compact ? 7 : 9, 4);
    ctx.fill();
    ctx.fillStyle = localJet.hp > 40 ? '#10b981' : '#ef4444';
    drawRoundRect(ctx, barX, boxY + (compact ? 30 : 48), Math.max(0, (localJet.hp / localJet.maxHp) * barW), compact ? 7 : 9, 4);
    ctx.fill();

    // AB Bar
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('AB', boxX + 10, boxY + (compact ? 52 : 76));
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    drawRoundRect(ctx, barX, boxY + (compact ? 45 : 68), barW, compact ? 7 : 9, 4);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    drawRoundRect(ctx, barX, boxY + (compact ? 45 : 68), Math.max(0, (localJet.boostMeter / 100) * barW), compact ? 7 : 9, 4);
    ctx.fill();

    ctx.fillStyle = localJet.ammo > 0 ? '#fb7185' : '#64748b';
    ctx.fillText(`MSL ${localJet.ammo}/${localJet.maxAmmo}`, boxX + 10, boxY + (compact ? 69 : 96));
    ctx.fillStyle = localJet.rollCooldown <= 0 ? '#38bdf8' : '#94a3b8';
    ctx.fillText(localJet.rollCooldown <= 0 ? 'ROLL OK' : `ROLL ${localJet.rollCooldown.toFixed(1)}s`, boxX + (compact ? 86 : 138), boxY + (compact ? 69 : 96));
    ctx.restore();

    // Corner Tactical Radar Minimap
    const mapW = compact ? 92 : 142;
    const mapH = compact ? 68 : 104;
    const mx = width - mapW - (compact ? 10 : 16);
    const my = hasTouch ? (compact ? 50 : 58) : height - mapH - (compact ? 12 : 18);
    const pad = compact ? 9 : 13;
    const spanX = Math.max(1, this.track.spline.maxX - this.track.spline.minX);
    const spanY = Math.max(1, this.track.spline.maxY - this.track.spline.minY);
    const scale = Math.min((mapW - pad * 2) / spanX, (mapH - pad * 2) / spanY);
    const mcx = (this.track.spline.minX + this.track.spline.maxX) / 2;
    const mcy = (this.track.spline.minY + this.track.spline.maxY) / 2;

    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 18, 0.72)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
    ctx.lineWidth = 1.2;
    drawRoundRect(ctx, mx, my, mapW, mapH, 8);
    ctx.fill();
    ctx.stroke();

    const toMX = (wx: number) => mx + mapW / 2 + (wx - mcx) * scale;
    const toMY = (wy: number) => my + mapH / 2 + (wy - mcy) * scale;
    ctx.beginPath();
    this.track.spline.points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(toMX(p.x), toMY(p.y));
      else ctx.lineTo(toMX(p.x), toMY(p.y));
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(56,189,248,0.42)';
    ctx.lineWidth = compact ? 2 : 3;
    ctx.stroke();

    for (const j of jets) {
      if (j.respawnTimer > 0) continue;
      const isL = j.id === localJet.id;
      ctx.fillStyle = isL ? '#fbbf24' : '#ef4444';
      ctx.beginPath();
      ctx.arc(toMX(j.x), toMY(j.y), isL ? (compact ? 4 : 5) : 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  public dispose(): void {
    disposeThreeContext(this.renderer, this.scene);
    this.jetRigs.clear();
    this.gateMeshes = [];
    this.pickupMeshes.clear();
    this.projMeshes.clear();
  }
}
