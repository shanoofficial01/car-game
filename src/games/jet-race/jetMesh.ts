import * as THREE from 'three';
import { getJetSpec, JET_LIVERIES } from './roster';

export interface JetMeshRig {
  root: THREE.Group;
  airframe: THREE.Group;
  afterburners: THREE.Mesh[];
  burnerCores: THREE.Mesh[];
  shieldSphere: THREE.Mesh;
  navLights: THREE.Mesh[];
}

/**
 * Builds a high-detail 3D fighter jet aligned so:
 *  +X = Nose / Forward
 *  -X = Exhaust Nozzles / Tail (behind-jet chase camera view)
 *  +Y = Up (canopy / vertical stabilizers)
 *  +Z = Starboard (right wing — green nav light)
 *  -Z = Port (left wing — red nav light)
 */
export function buildJetMesh3D(selectionId: string, colorIndex: number, castShadow: boolean): JetMeshRig {
  const spec = getJetSpec(selectionId);
  const livery = JET_LIVERIES[colorIndex % JET_LIVERIES.length] || ['#6b7785', '#d97706'];
  const primaryHex = livery[0];
  const accentHex = livery[1];

  const root = new THREE.Group();
  const airframe = new THREE.Group();
  root.add(airframe);

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(primaryHex),
    metalness: 0.78,
    roughness: 0.28,
    clearcoat: 0.45,
    clearcoatRoughness: 0.25,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    metalness: 0.5,
    roughness: 0.35,
  });

  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1e242e,
    metalness: 0.8,
    roughness: 0.32,
  });

  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4af37,
    metalness: 0.9,
    roughness: 0.08,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.86,
  });

  const sh = (m: THREE.Mesh) => {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    return m;
  };

  // Sculpted fuselage spine + tapered nose cone radome
  const fuselage = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.76, 6.2, 12), hullMat));
  fuselage.rotation.z = Math.PI / 2;
  fuselage.scale.set(1, 0.72, 1.35);
  airframe.add(fuselage);

  const nose = sh(new THREE.Mesh(new THREE.ConeGeometry(0.62, 3.2, 12), darkMat));
  nose.rotation.z = -Math.PI / 2;
  nose.position.set(4.65, -0.02, 0);
  nose.scale.set(0.75, 1, 1.15);
  airframe.add(nose);

  // Side intake ducts
  for (const side of [-1, 1]) {
    const intake = sh(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.56, 0.68), hullMat));
    intake.position.set(0.6, -0.22, side * 0.98);
    airframe.add(intake);
    const intakeHole = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.52), new THREE.MeshBasicMaterial({ color: 0x090d14 }));
    intakeHole.position.set(1.92, -0.22, side * 0.98);
    airframe.add(intakeHole);
  }

  // Gold-tinted bubble canopy
  const canopy = sh(new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 10), canopyMat));
  canopy.position.set(1.55, 0.48, 0);
  canopy.scale.set(2.45, 0.72, 0.76);
  airframe.add(canopy);

  // Distinct wing geometry per fighter jet
  const wingShape = new THREE.Shape();
  if (spec.wingStyle === 'phantom') {
    // Delta-canard dogfighter
    wingShape.moveTo(2.4, 0.5);
    wingShape.lineTo(-2.6, 4.4);
    wingShape.lineTo(-3.3, 4.1);
    wingShape.lineTo(-2.7, 0.6);
    wingShape.closePath();
    // Forward canards
    for (const side of [-1, 1]) {
      const canard = sh(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 1.8), accentMat));
      canard.position.set(2.1, 0.1, side * 1.15);
      canard.rotation.y = side * 0.35;
      airframe.add(canard);
    }
  } else if (spec.wingStyle === 'vanguard') {
    // Stealth diamond wing
    wingShape.moveTo(2.6, 0.7);
    wingShape.lineTo(-1.0, 4.9);
    wingShape.lineTo(-2.6, 4.2);
    wingShape.lineTo(-3.2, 0.9);
    wingShape.closePath();
  } else {
    // Swept interceptor wings
    wingShape.moveTo(1.7, 0.7);
    wingShape.lineTo(-1.4, 4.6);
    wingShape.lineTo(-2.5, 4.3);
    wingShape.lineTo(-1.9, 0.7);
    wingShape.closePath();
  }

  const wingExtrude = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelSize: 0.04,
    bevelThickness: 0.04,
    bevelSegments: 1,
  });
  wingExtrude.rotateX(Math.PI / 2);

  const rightWing = sh(new THREE.Mesh(wingExtrude, hullMat));
  rightWing.position.set(0, 0.08, 0);
  airframe.add(rightWing);

  const leftWing = sh(new THREE.Mesh(wingExtrude, hullMat));
  leftWing.scale.set(1, 1, -1);
  leftWing.position.set(0, 0.08, 0);
  airframe.add(leftWing);

  // Squadron stripes across wings
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.24, 2.2), accentMat);
    stripe.position.set(-1.3, 0.06, side * 2.5);
    airframe.add(stripe);

    // Wingtip missile rails
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.9, 8), darkMat);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(-1.85, -0.02, side * 4.4);
    airframe.add(rail);
  }

  // Horizontal tailplanes
  for (const side of [-1, 1]) {
    const stab = sh(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 2.2), hullMat));
    stab.position.set(-3.1, 0.0, side * 1.45);
    stab.rotation.y = side * 0.42;
    airframe.add(stab);
  }

  // Canted swept trapezoidal twin vertical tail fins (F-22 / Su-57 / F-15 style)
  const finShape = new THREE.Shape();
  finShape.moveTo(-3.75, 0);
  finShape.lineTo(-2.05, 0);
  finShape.lineTo(-3.05, 1.85);
  finShape.lineTo(-3.95, 1.85);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelSize: 0.02,
    bevelThickness: 0.02,
    bevelSegments: 1,
  });
  finGeo.translate(0, 0, -0.06);
  for (const side of [-1, 1]) {
    const fin = sh(new THREE.Mesh(finGeo, accentMat));
    fin.position.set(0, 0.22, side * 0.85);
    fin.rotation.x = side * 0.34;
    airframe.add(fin);
  }

  // Twin titanium exhaust nozzles + animated Mach-diamond afterburner cones
  const afterburners: THREE.Mesh[] = [];
  const burnerCores: THREE.Mesh[] = [];
  for (const ez of [-0.52, 0.52]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 0.95, 12), darkMat);
    nozzle.rotation.z = Math.PI / 2;
    nozzle.position.set(-3.4, 0, ez);
    airframe.add(nozzle);

    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.3, 3.6, 12), flameMat);
    cone.rotation.z = Math.PI / 2;
    cone.position.set(-5.3, 0, ez);
    airframe.add(cone);
    afterburners.push(cone);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.8, 10), coreMat);
    core.rotation.z = Math.PI / 2;
    core.position.set(-4.35, 0, ez);
    airframe.add(core);
    burnerCores.push(core);
  }

  // Wingtip navigation lights (Red Port -Z / Green Starboard +Z)
  const navLights: THREE.Mesh[] = [];
  const portLight = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  portLight.position.set(-1.9, 0.08, -4.45);
  airframe.add(portLight);
  navLights.push(portLight);

  const stbdLight = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0x10b981 }));
  stbdLight.position.set(-1.9, 0.08, 4.45);
  airframe.add(stbdLight);
  navLights.push(stbdLight);

  // Translucent energy shield sphere (visible on barrel roll or spawn shield)
  const shieldSphere = new THREE.Mesh(
    new THREE.SphereGeometry(4.8, 20, 14),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  shieldSphere.visible = false;
  root.add(shieldSphere);

  return {
    root,
    airframe,
    afterburners,
    burnerCores,
    shieldSphere,
    navLights,
  };
}
