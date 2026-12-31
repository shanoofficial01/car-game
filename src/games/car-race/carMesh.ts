import * as THREE from 'three';
import { CAR_LIVERIES, getCarSpec } from './roster';

export interface CarMeshRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheels: THREE.Group[];
  allWheelSpinners: THREE.Mesh[];
  brakeLights: THREE.MeshBasicMaterial[];
  nitroFlames: THREE.Mesh[];
  nitroInnerFlames: THREE.Mesh[];
}

/**
 * Builds a high-detail 3D sports car aligned so:
 *  +X = Front (hood, splitter, headlights)
 *  -X = Rear  (spoiler, diffuser, exhausts, brake lights — chase camera view!)
 *  +Y = Up
 *  +Z = Right
 */
export function buildCarMesh3D(selectionId: string, colorIndex: number, castShadow: boolean): CarMeshRig {
  const spec = getCarSpec(selectionId);
  const livery = CAR_LIVERIES[colorIndex % CAR_LIVERIES.length] || [spec.accentColor, spec.secondaryColor];
  const baseHex = spec.bodyStyle === 'bmw' && colorIndex % 2 === 1 ? '#e9eef5' : livery[0];
  const trimHex = livery[1];

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(baseHex),
    metalness: 0.72,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x161a22,
    metalness: 0.45,
    roughness: 0.42,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    metalness: 0.85,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.92,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd8dee9,
    metalness: 0.92,
    roughness: 0.16,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x12151a,
    roughness: 0.88,
    metalness: 0.05,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.9,
    roughness: 0.22,
  });

  const caliperMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

  const enableShadow = (m: THREE.Mesh) => {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    return m;
  };

  // Lower chassis / underbody skirt & carbon splitter
  const chassis = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(4.95, 0.46, 2.24), carbonMat));
  chassis.position.set(0, 0.56, 0);
  bodyGroup.add(chassis);

  const splitter = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 2.26), carbonMat));
  splitter.position.set(2.42, 0.34, 0);
  bodyGroup.add(splitter);

  const diffuser = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 2.12), carbonMat));
  diffuser.position.set(-2.4, 0.42, 0);
  bodyGroup.add(diffuser);
  for (const dz of [-0.72, -0.36, 0.36, 0.72]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.05), carbonMat);
    fin.position.set(-2.48, 0.4, dz);
    bodyGroup.add(fin);
  }

  // Main painted body & distinct silhouette per iconic car
  if (spec.bodyStyle === 'supra') {
    const lowerBody = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(4.78, 0.58, 2.18), paintMat));
    lowerBody.position.set(-0.04, 0.88, 0);
    bodyGroup.add(lowerBody);

    // Sculpted sloped hood
    const hood = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.32, 2.04), paintMat));
    hood.position.set(1.42, 1.08, 0);
    hood.rotation.z = -0.14;
    bodyGroup.add(hood);

    // Flared wide rear haunches
    for (const side of [-1, 1]) {
      const haunch = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.56, 0.34), paintMat));
      haunch.position.set(-1.42, 0.96, side * 1.02);
      bodyGroup.add(haunch);
    }

    // Sculpted fastback wraparound greenhouse
    const supraCabinShape = new THREE.Shape();
    supraCabinShape.moveTo(-1.48, 1.12);
    supraCabinShape.lineTo(-0.68, 1.66);
    supraCabinShape.lineTo(0.28, 1.66);
    supraCabinShape.lineTo(0.96, 1.12);
    supraCabinShape.closePath();
    const supraCabinGeo = new THREE.ExtrudeGeometry(supraCabinShape, {
      depth: 1.56,
      bevelEnabled: true,
      bevelSize: 0.05,
      bevelThickness: 0.05,
      bevelSegments: 2,
    });
    supraCabinGeo.translate(0, 0, -0.78);
    const cabin = enableShadow(new THREE.Mesh(supraCabinGeo, glassMat));
    bodyGroup.add(cabin);

    const roof = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.08, 1.48), paintMat));
    roof.position.set(-0.2, 1.69, 0);
    bodyGroup.add(roof);

    // Iconic tall curved hoop wing!
    for (const side of [-1, 1]) {
      const pillar = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.68, 0.12), paintMat));
      pillar.position.set(-2.05, 1.44, side * 0.88);
      pillar.rotation.z = 0.22;
      bodyGroup.add(pillar);
    }
    const wingBlade = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 2.02), paintMat));
    wingBlade.position.set(-2.14, 1.78, 0);
    wingBlade.rotation.z = 0.12;
    bodyGroup.add(wingBlade);
  } else if (spec.bodyStyle === 'bmw') {
    const lowerBody = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(4.68, 0.62, 2.08), paintMat));
    lowerBody.position.set(0, 0.9, 0);
    bodyGroup.add(lowerBody);

    // Boxy E30 hood & fenders
    const hood = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.24, 1.98), paintMat));
    hood.position.set(1.52, 1.16, 0);
    hood.rotation.z = -0.05;
    bodyGroup.add(hood);

    // Motorsport tri-stripe running nose to tail
    const stripeSpecs = [
      [0x0ea5e9, -0.22],
      [0x1e3a8a, -0.08],
      [0xdc2626, 0.06],
    ] as const;
    for (const [col, sz] of stripeSpecs) {
      const sm = new THREE.MeshBasicMaterial({ color: col });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.03, 0.13), sm);
      strip.position.set(0, 1.29, sz);
      bodyGroup.add(strip);
      const roofStrip = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.03, 0.13), sm);
      roofStrip.position.set(-0.18, 1.81, sz);
      bodyGroup.add(roofStrip);
    }

    // Upright touring greenhouse
    const cabin = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.62, 1.66), glassMat));
    cabin.position.set(-0.18, 1.46, 0);
    bodyGroup.add(cabin);
    const roof = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 1.62), paintMat));
    roof.position.set(-0.18, 1.76, 0);
    bodyGroup.add(roof);

    // Boxy lip wing
    const wing = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 1.94), new THREE.MeshStandardMaterial({ color: trimHex, roughness: 0.3, metalness: 0.5 })));
    wing.position.set(-2.14, 1.38, 0);
    bodyGroup.add(wing);
  } else {
    // Low dramatic Italian wedge supercar (Countach-inspired)
    const wedgeBase = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(4.92, 0.44, 2.34), paintMat));
    wedgeBase.position.set(-0.04, 0.78, 0);
    bodyGroup.add(wedgeBase);

    const noseWedge = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.34, 2.16), paintMat));
    noseWedge.position.set(1.42, 0.88, 0);
    noseWedge.rotation.z = -0.22;
    bodyGroup.add(noseWedge);

    const lamboCabinShape = new THREE.Shape();
    lamboCabinShape.moveTo(-0.82, 0.98);
    lamboCabinShape.lineTo(-0.35, 1.42);
    lamboCabinShape.lineTo(0.35, 1.4);
    lamboCabinShape.lineTo(1.38, 0.98);
    lamboCabinShape.closePath();
    const lamboCabinGeo = new THREE.ExtrudeGeometry(lamboCabinShape, {
      depth: 1.52,
      bevelEnabled: true,
      bevelSize: 0.04,
      bevelThickness: 0.04,
      bevelSegments: 2,
    });
    lamboCabinGeo.translate(0, 0, -0.76);
    const cabin = enableShadow(new THREE.Mesh(lamboCabinGeo, glassMat));
    bodyGroup.add(cabin);
    const roof = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.07, 1.46), paintMat));
    roof.position.set(0.0, 1.44, 0);
    bodyGroup.add(roof);

    // Slatted matte-black V12 engine deck louvers
    const engineDeck = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.26, 1.66), carbonMat));
    engineDeck.position.set(-1.35, 1.12, 0);
    engineDeck.rotation.z = 0.08;
    bodyGroup.add(engineDeck);
    for (let i = 0; i < 4; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 1.54), carbonMat);
      slat.position.set(-0.9 - i * 0.28, 1.28, 0);
      bodyGroup.add(slat);
    }

    // Wide bolted wedge wing with endplates
    for (const side of [-1, 1]) {
      const strut = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.56, 0.08), carbonMat));
      strut.position.set(-2.12, 1.32, side * 0.72);
      bodyGroup.add(strut);
      const endplate = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.07), paintMat));
      endplate.position.set(-2.18, 1.56, side * 1.18);
      bodyGroup.add(endplate);
    }
    const blade = enableShadow(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 2.38), paintMat));
    blade.position.set(-2.18, 1.62, 0);
    blade.rotation.z = 0.1;
    bodyGroup.add(blade);
  }

  // Side mirrors
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.28), paintMat);
    mirror.position.set(0.66, 1.26, side * 1.08);
    bodyGroup.add(mirror);
  }

  // Headlight housings
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc });
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.42), headMat);
    hl.position.set(2.42, 0.84, side * 0.72);
    bodyGroup.add(hl);
  }

  // Glowing Rear Taillights (intensify under braking / drifting!)
  const brakeLights: THREE.MeshBasicMaterial[] = [];
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 1.88), carbonMat);
  rearBar.position.set(-2.42, 0.96, 0);
  bodyGroup.add(rearBar);

  for (const tz of [-0.72, -0.44, 0.44, 0.72]) {
    const bm = new THREE.MeshBasicMaterial({ color: 0x991b1b });
    brakeLights.push(bm);
    const lamp =
      spec.bodyStyle === 'supra'
        ? new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 10), bm)
        : new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.22), bm);
    if (spec.bodyStyle === 'supra') lamp.rotation.z = Math.PI / 2;
    lamp.position.set(-2.44, 0.96, tz);
    bodyGroup.add(lamp);
  }

  // Metallic exhaust pipes & animated Nitro cones
  const nitroFlames: THREE.Mesh[] = [];
  const nitroInnerFlames: THREE.Mesh[] = [];
  const exhaustZs = spec.bodyStyle === 'lambo' ? [-0.36, 0.36] : [-0.66, 0.66];
  for (const ez of exhaustZs) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.36, 12), chromeMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(-2.46, 0.42, ez);
    bodyGroup.add(pipe);

    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.18, 2.2, 10), flameMat);
    flame.rotation.z = Math.PI / 2;
    flame.position.set(-3.65, 0.42, ez);
    flame.visible = false;
    bodyGroup.add(flame);
    nitroFlames.push(flame);

    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.09, 1.3, 8), innerMat);
    inner.rotation.z = Math.PI / 2;
    inner.position.set(-3.2, 0.42, ez);
    inner.visible = false;
    bodyGroup.add(inner);
    nitroInnerFlames.push(inner);
  }

  // 4 Real 3D rubber tires + alloy rims + red calipers
  const frontWheels: THREE.Group[] = [];
  const allWheelSpinners: THREE.Mesh[] = [];
  const wheelCoords: Array<[number, number, boolean]> = [
    [1.46, -1.08, true],
    [1.46, 1.08, true],
    [-1.48, -1.12, false],
    [-1.48, 1.12, false],
  ];

  for (const [wx, wz, isFront] of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.42, wz);
    root.add(pivot);
    if (isFront) frontWheels.push(pivot);

    const tireGeo = new THREE.CylinderGeometry(0.42, 0.42, isFront ? 0.32 : 0.4, 16);
    tireGeo.rotateX(Math.PI / 2);
    const tire = enableShadow(new THREE.Mesh(tireGeo, tireMat));
    pivot.add(tire);
    allWheelSpinners.push(tire);

    const rimGeo = new THREE.CylinderGeometry(0.26, 0.26, isFront ? 0.34 : 0.42, 10);
    rimGeo.rotateX(Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    tire.add(rim);

    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.12), caliperMat);
    cal.position.set(-0.14, 0.1, wz > 0 ? 0.08 : -0.08);
    pivot.add(cal);
  }

  return {
    root,
    bodyGroup,
    frontWheels,
    allWheelSpinners,
    brakeLights,
    nitroFlames,
    nitroInnerFlames,
  };
}
