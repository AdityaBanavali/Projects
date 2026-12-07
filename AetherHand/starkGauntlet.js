import * as THREE from 'three';

const CYAN = 0x00f0ff;
const CYAN_BRIGHT = 0x80f8ff;
const STARK_GOLD = 0xffb703;
const GOLD_FILL = 0x7a4e00;
const CYAN_FILL = 0x00587a;

const dampFactor = (lambda, dt) => 1 - Math.exp(-lambda * dt);

function makeHoloMesh(geometry, fillColor, edgeColor, fillOpacity = 0.1, edgeOpacity = 0.45) {
  const holder = new THREE.Group();

  const fillMat = new THREE.MeshBasicMaterial({
    color: fillColor,
    transparent: true,
    opacity: fillOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const edgeMat = new THREE.LineBasicMaterial({
    color: edgeColor,
    transparent: true,
    opacity: edgeOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geometry, fillMat);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 20), edgeMat);
  holder.add(mesh, edges);
  return holder;
}

export function createStarkGauntlet() {
  const group = new THREE.Group();
  const gauntletPivot = new THREE.Group();
  gauntletPivot.position.y = -0.15;
  group.add(gauntletPivot);

  const explodableParts = [];
  const leaderLinks = [];
  const tmpWorld = new THREE.Vector3();
  const tmpAnchor = new THREE.Vector3();

  function registerExplodable(part, anchorParent, anchorLocalPos, normalDir, explodeDistance, flareAmount = 0) {
    part.userData.basePos = part.position.clone();
    part.userData.normalDir = normalDir.clone().normalize();
    part.userData.explodeDistance = explodeDistance;
    part.userData.flareAmount = flareAmount;
    explodableParts.push(part);

    const anchor = new THREE.Object3D();
    anchor.position.copy(anchorLocalPos);
    anchorParent.add(anchor);

    const lineGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(6);
    lineGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const lineMat = new THREE.LineBasicMaterial({
      color: CYAN,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    lineMat.userData.dynamicAlpha = true;

    const line = new THREE.Line(lineGeo, lineMat);
    line.frustumCulled = false;
    gauntletPivot.add(line);

    leaderLinks.push({ part, anchor, line, lineGeo, lineMat });
  }

  // ==========================================================================
  // 1. Forearm & Wrist
  // ==========================================================================
  const forearmGroup = new THREE.Group();
  gauntletPivot.add(forearmGroup);

  // Inner glowing holographic core
  const forearmCoreGeo = new THREE.CylinderGeometry(0.24, 0.38, 1.75, 8, 4);
  const forearmCoreFill = new THREE.Mesh(
    forearmCoreGeo,
    new THREE.MeshBasicMaterial({
      color: CYAN_FILL,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const forearmCoreWire = new THREE.Mesh(
    forearmCoreGeo,
    new THREE.MeshBasicMaterial({
      color: CYAN,
      wireframe: true,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  forearmCoreFill.position.y = -1.18;
  forearmCoreWire.position.y = -1.18;
  forearmGroup.add(forearmCoreFill, forearmCoreWire);

  // Tapered forearm armor plates (2 circumferential tiers of 6 plates)
  const plateTiers = [
    { y: -0.74, radius: 0.42, w: 0.28, h: 0.48, d: 0.08, gold: true },
    { y: -1.38, radius: 0.52, w: 0.34, h: 0.62, d: 0.09, gold: false },
  ];

  for (const tier of plateTiers) {
    const segCount = 6;
    for (let i = 0; i < segCount; i++) {
      const a = (i / segCount) * Math.PI * 2 + (tier.gold ? 0 : Math.PI / 6);
      const radial = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const plate = makeHoloMesh(
        new THREE.BoxGeometry(tier.w, tier.h, tier.d),
        tier.gold || i % 2 === 0 ? GOLD_FILL : CYAN_FILL,
        tier.gold || i % 2 === 0 ? STARK_GOLD : CYAN,
        0.1,
        0.45
      );
      plate.position.set(radial.x * tier.radius, tier.y, radial.z * tier.radius);
      plate.lookAt(radial.x * 3, tier.y, radial.z * 3);
      forearmGroup.add(plate);

      const normal = new THREE.Vector3(radial.x, -0.14, radial.z).normalize();
      registerExplodable(
        plate,
        forearmGroup,
        new THREE.Vector3(0, tier.y, 0),
        normal,
        1.15 + (i % 2) * 0.25,
        0.09
      );
    }
  }

  // Rotating Wrist Actuator Rings
  const wristRings = [];
  const wristConfigs = [
    { y: -0.28, r: 0.42, tube: 0.022, color: CYAN, speed: 0.85, explode: 0.65 },
    { y: -0.37, r: 0.47, tube: 0.026, color: STARK_GOLD, speed: -0.65, explode: 0.8 },
    { y: -0.46, r: 0.4, tube: 0.018, color: CYAN_BRIGHT, speed: 1.1, explode: 0.55 },
  ];

  for (const cfg of wristConfigs) {
    const ringGroup = new THREE.Group();
    ringGroup.position.y = cfg.y;
    ringGroup.rotation.x = Math.PI / 2;

    const ringMesh = new THREE.Mesh(
      new THREE.TorusGeometry(cfg.r, cfg.tube, 6, 36),
      new THREE.MeshBasicMaterial({
        color: cfg.color,
        wireframe: true,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ringGroup.add(ringMesh);

    // Actuator pips on ring
    const pipGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
    const pipMat = new THREE.MeshBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let p = 0; p < 4; p++) {
      const pa = (p / 4) * Math.PI * 2;
      const pip = new THREE.Mesh(pipGeo, pipMat);
      pip.position.set(Math.cos(pa) * cfg.r, Math.sin(pa) * cfg.r, 0);
      ringGroup.add(pip);
    }

    forearmGroup.add(ringGroup);
    wristRings.push({ group: ringGroup, speed: cfg.speed });
    registerExplodable(
      ringGroup,
      forearmGroup,
      new THREE.Vector3(0, cfg.y, 0),
      new THREE.Vector3(0, -1, 0.25),
      cfg.explode,
      0.03
    );
  }

  // ==========================================================================
  // 2. Palm & Repulsor Arc Reactor
  // ==========================================================================
  const palmGroup = new THREE.Group();
  palmGroup.position.y = 0.24;
  gauntletPivot.add(palmGroup);

  // Inner palm core block
  const palmCore = makeHoloMesh(
    new THREE.BoxGeometry(0.76, 0.78, 0.16),
    CYAN_FILL,
    CYAN,
    0.1,
    0.38
  );
  palmGroup.add(palmCore);

  // Front & Back Palm Armor Plates (explode along +/- Z)
  const frontPalmPlate = makeHoloMesh(
    new THREE.BoxGeometry(0.84, 0.82, 0.08),
    GOLD_FILL,
    STARK_GOLD,
    0.1,
    0.45
  );
  frontPalmPlate.position.z = 0.12;
  palmGroup.add(frontPalmPlate);
  registerExplodable(frontPalmPlate, palmGroup, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 1), 0.95, 0.06);

  const backPalmPlate = makeHoloMesh(
    new THREE.BoxGeometry(0.86, 0.84, 0.09),
    GOLD_FILL,
    STARK_GOLD,
    0.1,
    0.45
  );
  backPalmPlate.position.z = -0.12;
  palmGroup.add(backPalmPlate);
  registerExplodable(backPalmPlate, palmGroup, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1), 1.05, 0.07);

  // Side Palm Knuckle Guards
  for (const side of [-1, 1]) {
    const guard = makeHoloMesh(
      new THREE.BoxGeometry(0.12, 0.72, 0.24),
      CYAN_FILL,
      CYAN,
      0.1,
      0.42
    );
    guard.position.set(side * 0.46, 0, 0);
    palmGroup.add(guard);
    registerExplodable(guard, palmGroup, new THREE.Vector3(0, 0, 0), new THREE.Vector3(side, 0, 0.1), 0.9, 0.05);
  }

  // Palm Arc Reactor / Repulsor Emitter
  const repulsorGroup = new THREE.Group();
  repulsorGroup.position.set(0, 0.02, 0.18);
  palmGroup.add(repulsorGroup);

  const repulsorCoreMat = new THREE.MeshBasicMaterial({
    color: CYAN_BRIGHT,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  repulsorCoreMat.userData.dynamicAlpha = true;
  const repulsorCore = new THREE.Mesh(new THREE.CircleGeometry(0.14, 32), repulsorCoreMat);
  repulsorGroup.add(repulsorCore);

  const repulsorRing1 = new THREE.Mesh(
    new THREE.RingGeometry(0.17, 0.21, 6),
    new THREE.MeshBasicMaterial({
      color: STARK_GOLD,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const repulsorRing2 = new THREE.Mesh(
    new THREE.TorusGeometry(0.26, 0.014, 6, 32),
    new THREE.MeshBasicMaterial({
      color: CYAN,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const repulsorRing3 = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.33, 12),
    new THREE.MeshBasicMaterial({
      color: STARK_GOLD,
      wireframe: true,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  repulsorGroup.add(repulsorRing1, repulsorRing2, repulsorRing3);

  const pulseRingMat = new THREE.MeshBasicMaterial({
    color: CYAN_BRIGHT,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  pulseRingMat.userData.dynamicAlpha = true;
  const pulseRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.29, 48), pulseRingMat);
  repulsorGroup.add(pulseRing);

  registerExplodable(repulsorGroup, palmGroup, new THREE.Vector3(0, 0, 0.05), new THREE.Vector3(0, 0, 1), 1.35, 0.08);

  // ==========================================================================
  // 3. Articulated Fingers (5 segmented assemblies: base, mid, tip)
  // ==========================================================================
  const fingerConfigs = [
    { name: 'thumb', pos: [-0.46, -0.14, 0.06], rotZ: 0.62, rotY: 0.45, len: [0.3, 0.26, 0.22], width: 0.14, isThumb: true },
    { name: 'index', pos: [-0.31, 0.44, 0], rotZ: 0.06, rotY: 0, len: [0.38, 0.3, 0.23], width: 0.13, isThumb: false },
    { name: 'middle', pos: [-0.1, 0.46, 0], rotZ: 0.01, rotY: 0, len: [0.43, 0.34, 0.25], width: 0.135, isThumb: false },
    { name: 'ring', pos: [0.11, 0.44, 0], rotZ: -0.03, rotY: 0, len: [0.39, 0.31, 0.23], width: 0.13, isThumb: false },
    { name: 'pinky', pos: [0.32, 0.4, 0], rotZ: -0.08, rotY: 0, len: [0.31, 0.25, 0.2], width: 0.115, isThumb: false },
  ];

  const jointMat = new THREE.MeshBasicMaterial({
    color: CYAN_BRIGHT,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const fingerAssemblies = fingerConfigs.map((cfg, fIdx) => {
    const basePivot = new THREE.Group();
    basePivot.position.set(...cfg.pos);
    basePivot.rotation.z = cfg.rotZ;
    basePivot.rotation.y = cfg.rotY;
    palmGroup.add(basePivot);

    const midPivot = new THREE.Group();
    midPivot.position.y = cfg.len[0];
    const tipPivot = new THREE.Group();
    tipPivot.position.y = cfg.len[1];

    const segLengths = cfg.len;
    const pivots = [basePivot, midPivot, tipPivot];

    pivots.forEach((pivot, sIdx) => {
      if (sIdx > 0) {
        pivots[sIdx - 1].add(pivot);
      }

      const segLen = segLengths[sIdx];
      const segWidth = cfg.width * (1 - sIdx * 0.14);

      // Glowing joint node
      const joint = new THREE.Mesh(new THREE.OctahedronGeometry(segWidth * 0.46, 0), jointMat);
      pivot.add(joint);

      // Inner mechanical bone link
      const link = new THREE.Mesh(
        new THREE.CylinderGeometry(segWidth * 0.22, segWidth * 0.26, segLen, 6),
        new THREE.MeshBasicMaterial({
          color: CYAN,
          wireframe: true,
          transparent: true,
          opacity: 0.35,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      link.position.y = segLen * 0.5;
      pivot.add(link);

      // Explodable Stark Gold / Cyan finger armor shell
      const shell = makeHoloMesh(
        new THREE.BoxGeometry(segWidth, segLen * 0.84, segWidth * 0.92),
        sIdx % 2 === 0 ? GOLD_FILL : CYAN_FILL,
        sIdx % 2 === 0 ? STARK_GOLD : CYAN,
        0.1,
        0.45
      );
      shell.position.set(0, segLen * 0.5, 0);
      pivot.add(shell);

      const explodeNormal = cfg.isThumb
        ? new THREE.Vector3(-0.7, 0.3 + sIdx * 0.25, 0.5)
        : new THREE.Vector3((fIdx - 2.5) * 0.18, 0.45 + sIdx * 0.3, -0.35);

      registerExplodable(
        shell,
        pivot,
        new THREE.Vector3(0, segLen * 0.5, 0),
        explodeNormal,
        0.48 + sIdx * 0.22,
        0.025
      );
    });

    return {
      isThumb: cfg.isThumb,
      baseRotZ: cfg.rotZ,
      baseRotY: cfg.rotY,
      basePivot,
      midPivot,
      tipPivot,
      curl: 0.15,
    };
  });

  // Smoothed runtime physics state
  const animState = {
    wristX: 0,
    wristY: 0,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    flare: 0,
    repulsorCharge: 0.25,
    cadExplode: 0,
    pulsePhase: 0,
  };

  return {
    group,
    update(dt, elapsed, explodeFactor, _shockwave = 0, _waveFront = 0, telemetry = null) {
      const fadeAlpha = group.userData.fadeAlpha !== undefined ? group.userData.fadeAlpha : 1;

      const hasHand = Boolean(telemetry && telemetry.handActive);
      const targetWristX = hasHand ? telemetry.wristX : 0;
      const targetWristY = hasHand ? telemetry.wristY : 0;
      const targetRotX = hasHand ? telemetry.rotX : 0;
      const targetRotY = hasHand ? telemetry.rotY : 0;
      const targetRotZ = hasHand ? telemetry.rotZ : 0;

      const posAlpha = dampFactor(8.5, dt);
      animState.wristX = THREE.MathUtils.lerp(animState.wristX, targetWristX, posAlpha);
      animState.wristY = THREE.MathUtils.lerp(animState.wristY, targetWristY, posAlpha);
      animState.rotX = THREE.MathUtils.lerp(animState.rotX, targetRotX, posAlpha);
      animState.rotY = THREE.MathUtils.lerp(animState.rotY, targetRotY, posAlpha);
      animState.rotZ = THREE.MathUtils.lerp(animState.rotZ, targetRotZ, posAlpha);

      gauntletPivot.position.x = animState.wristX;
      gauntletPivot.position.y = -0.15 + animState.wristY + (hasHand ? 0 : Math.sin(elapsed * 1.6) * 0.05);
      gauntletPivot.rotation.set(animState.rotX, animState.rotY, animState.rotZ);

      // Armor state: Open Palm -> flare + repulsor spin-up; Closed Fist -> tight combat lock
      let targetFlare = 0;
      let targetCharge = 0.25;
      if (hasHand && telemetry.isClosedFist) {
        targetFlare = -0.85;
        targetCharge = 0.1;
      } else if (hasHand && telemetry.isOpenPalm) {
        targetFlare = 0.85;
        targetCharge = 1.0;
      }

      animState.flare = THREE.MathUtils.lerp(animState.flare, targetFlare, dampFactor(10, dt));
      animState.repulsorCharge = THREE.MathUtils.lerp(animState.repulsorCharge, targetCharge, dampFactor(5.5, dt));

      const targetCad = Math.max(explodeFactor, hasHand ? (telemetry.cadExplode || 0) : 0);
      animState.cadExplode = THREE.MathUtils.lerp(animState.cadExplode, targetCad, dampFactor(7.0, dt));

      // Rotate wrist actuator rings
      for (const wr of wristRings) {
        wr.group.rotation.z += dt * wr.speed * (1 + animState.repulsorCharge * 2.2);
      }

      // Repulsor core & rings spin-up + expanding energy ring
      const spinSpeed = 1 + animState.repulsorCharge * 5.2;
      repulsorRing1.rotation.z += dt * 1.4 * spinSpeed;
      repulsorRing2.rotation.z -= dt * 1.1 * spinSpeed;
      repulsorRing3.rotation.z += dt * 0.7 * spinSpeed;

      repulsorCore.scale.setScalar(0.92 + animState.repulsorCharge * 0.38 + Math.sin(elapsed * 8) * 0.05);
      repulsorCoreMat.opacity = (0.55 + animState.repulsorCharge * 0.45) * fadeAlpha;

      if (animState.repulsorCharge > 0.45) {
        animState.pulsePhase = (animState.pulsePhase + dt * (0.9 + animState.repulsorCharge * 1.1)) % 1;
        pulseRing.scale.setScalar(1 + animState.pulsePhase * 2.1);
        pulseRingMat.opacity = (1 - animState.pulsePhase) * 0.75 * animState.repulsorCharge * fadeAlpha;
      } else {
        pulseRingMat.opacity = THREE.MathUtils.lerp(pulseRingMat.opacity, 0, dampFactor(8, dt));
      }

      // Live 5-finger curl articulation
      const targetCurls = hasHand && telemetry.fingerCurls
        ? telemetry.fingerCurls
        : [0.16, 0.14, 0.14, 0.16, 0.2];

      const curlAlpha = dampFactor(14, dt);
      for (let i = 0; i < fingerAssemblies.length; i++) {
        const f = fingerAssemblies[i];
        f.curl = THREE.MathUtils.lerp(f.curl, targetCurls[i], curlAlpha);

        if (f.isThumb) {
          f.basePivot.rotation.z = f.baseRotZ - f.curl * 0.55;
          f.basePivot.rotation.y = f.baseRotY + f.curl * 0.45;
          f.basePivot.rotation.x = f.curl * 0.55;
          f.midPivot.rotation.x = f.curl * 0.85;
          f.tipPivot.rotation.x = f.curl * 0.65;
        } else {
          f.basePivot.rotation.x = f.curl * 1.18;
          f.midPivot.rotation.x = f.curl * 1.38;
          f.tipPivot.rotation.x = f.curl * 0.95;
        }
      }

      // Apply armor flare / combat lock + normal-vector CAD explosion
      for (const part of explodableParts) {
        const { basePos, normalDir, explodeDistance, flareAmount } = part.userData;
        const offset = animState.flare * flareAmount + animState.cadExplode * explodeDistance;
        part.position.copy(basePos).addScaledVector(normalDir, offset);
      }

      // Update glowing HUD leader lines connecting floating pieces back to core
      gauntletPivot.updateMatrixWorld(true);
      const lineAlpha = THREE.MathUtils.clamp((animState.cadExplode - 0.04) * 1.4, 0, 0.78) * fadeAlpha;

      for (const link of leaderLinks) {
        link.lineMat.opacity = lineAlpha;
        if (lineAlpha > 0.01) {
          link.anchor.getWorldPosition(tmpAnchor);
          gauntletPivot.worldToLocal(tmpAnchor);
          link.part.getWorldPosition(tmpWorld);
          gauntletPivot.worldToLocal(tmpWorld);

          const arr = link.lineGeo.attributes.position.array;
          arr[0] = tmpAnchor.x;
          arr[1] = tmpAnchor.y;
          arr[2] = tmpAnchor.z;
          arr[3] = tmpWorld.x;
          arr[4] = tmpWorld.y;
          arr[5] = tmpWorld.z;
          link.lineGeo.attributes.position.needsUpdate = true;
        }
      }
    },
  };
}
