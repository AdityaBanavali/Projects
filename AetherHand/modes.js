import * as THREE from 'three';
import { createStarkGauntlet } from './starkGauntlet.js';

function disposeGroup(group) {
  group.traverse((obj) => {
    if (obj.geometry) {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        for (const val of Object.values(mat)) {
          if (val && typeof val.dispose === 'function') {
            val.dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}

function setGroupOpacity(group, alpha) {
  group.userData.fadeAlpha = alpha;
  group.traverse((obj) => {
    if (!obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (mat.userData.dynamicAlpha) continue;
      if (mat.uniforms && mat.uniforms.uOpacity) {
        mat.uniforms.uOpacity.value = alpha;
      } else {
        if (mat.userData.baseOpacity === undefined) {
          mat.userData.baseOpacity = mat.opacity;
        }
        mat.transparent = true;
        mat.opacity = mat.userData.baseOpacity * alpha;
      }
    }
  });
}

// ============================================================================
// 1. PARTICLE CORE (10,500 swirling spherical/galaxy particles)
// ============================================================================
function createParticleCore() {
  const group = new THREE.Group();
  const count = 10500;

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);

  const cyan = new THREE.Color(0x00f0ff);
  const electricBlue = new THREE.Color(0x1a75ff);
  const magenta = new THREE.Color(0xff00aa);
  const tmpColor = new THREE.Color();

  const armCount = 3;

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const isCore = i < count * 0.28;

    let x, y, z, rNorm;

    if (isCore) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = Math.pow(Math.random(), 0.55) * 1.15;

      x = r * Math.sin(phi) * Math.cos(theta);
      y = r * Math.sin(phi) * Math.sin(theta);
      z = r * Math.cos(phi);
      rNorm = r / 2.8;
    } else {
      const arm = i % armCount;
      const radius = 0.55 + Math.pow(Math.random(), 0.72) * 2.25;
      const spinAngle = radius * 1.95;
      const armAngle = (arm / armCount) * Math.PI * 2;
      const spread = (Math.random() - 0.5) * (0.45 + radius * 0.16);
      const angle = armAngle + spinAngle + spread;

      const thickness = (Math.random() - 0.5) * (0.55 * Math.exp(-radius * 0.45) + 0.14);
      x = Math.cos(angle) * radius;
      y = thickness + Math.sin(radius * 2.2 + arm) * 0.14;
      z = Math.sin(angle) * radius;
      rNorm = radius / 2.8;
    }

    positions[i3] = x;
    positions[i3 + 1] = y;
    positions[i3 + 2] = z;

    if (rNorm < 0.35) {
      tmpColor.lerpColors(cyan, electricBlue, rNorm / 0.35);
    } else {
      tmpColor.lerpColors(electricBlue, magenta, (rNorm - 0.35) / 0.65);
    }
    if (Math.random() < 0.14) {
      tmpColor.lerp(cyan, 0.7);
    }

    colors[i3] = tmpColor.r;
    colors[i3 + 1] = tmpColor.g;
    colors[i3 + 2] = tmpColor.b;

    sizes[i] = isCore ? 14 + Math.random() * 18 : 10 + Math.random() * 22;
    phases[i] = Math.random() * Math.PI * 2;
    speeds[i] = (0.35 + Math.random() * 0.65) * (isCore ? 1.2 : 0.7);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uExplode: { value: 0 },
      uShockwave: { value: 0 },
      uWaveFront: { value: 0 },
      uOpacity: { value: 1 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aPhase;
      attribute float aSpeed;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vShockBoost;
      uniform float uTime;
      uniform float uExplode;
      uniform float uShockwave;
      uniform float uWaveFront;
      uniform float uPixelRatio;

      void main() {
        vColor = color;
        vec3 pos = position;
        float r = length(pos.xz) + 0.001;
        float swirl = uTime * 0.32 * aSpeed / (0.55 + r * 0.45);
        float c = cos(swirl);
        float s = sin(swirl);
        pos.xz = mat2(c, -s, s, c) * pos.xz;

        pos.y += sin(uTime * 1.4 + aPhase) * 0.04;

        float dist3D = length(pos);
        vec3 dir = normalize(pos + vec3(0.0001));

        // Traveling radial shockwave shell + smooth recoil into formation
        float waveBand = exp(-pow((dist3D / 2.8) - uWaveFront, 2.0) * 14.0);
        float blast = uShockwave * (1.2 + 2.2 * waveBand) * (0.75 + 0.5 * sin(aPhase * 3.0));
        float steadyExplode = uExplode * (0.9 + 0.7 * sin(aPhase * 3.0));
        pos += dir * (blast + steadyExplode);

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = aSize * (1.0 + uShockwave * 0.45 * waveBand) * uPixelRatio * (1.0 / max(-mvPosition.z, 0.8));
        gl_Position = projectionMatrix * mvPosition;
        vAlpha = 0.72 + 0.28 * sin(uTime * 2.2 + aPhase);
        vShockBoost = uShockwave * waveBand;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vShockBoost;
      uniform float uOpacity;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = dot(uv, uv);
        if (d > 0.25) discard;
        float glow = exp(-d * 18.0);
        float core = smoothstep(0.08, 0.0, d);
        vec3 boostCol = mix(vColor, vec3(0.55, 0.96, 1.0), clamp(vShockBoost * 0.85, 0.0, 0.85));
        vec3 col = boostCol * glow + vec3(0.75, 0.96, 1.0) * core * (0.6 + vShockBoost * 0.6);
        gl_FragColor = vec4(col, glow * vAlpha * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
  });

  const points = new THREE.Points(geometry, material);
  group.add(points);

  return {
    group,
    update(dt, elapsed, explodeFactor, shockwave = 0, waveFront = 0) {
      material.uniforms.uTime.value = elapsed;
      material.uniforms.uExplode.value = explodeFactor;
      material.uniforms.uShockwave.value = shockwave;
      material.uniforms.uWaveFront.value = waveFront;
      points.rotation.y += dt * (0.08 + shockwave * 0.25);
    },
  };
}

// ============================================================================
// 2. WIREFRAME REACTOR (Nested torus knots, icosahedrons & orbital rings)
// ============================================================================
function createWireframeReactor() {
  const group = new THREE.Group();

  const makeGlowMat = (color, opacity, wireframe = true) =>
    new THREE.MeshBasicMaterial({
      color,
      wireframe,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

  const innerCore = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.48, 2),
    makeGlowMat(0x00f0ff, 0.32, false)
  );
  const innerWire = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.55, 1),
    makeGlowMat(0xffffff, 0.85, true)
  );
  group.add(innerCore, innerWire);

  const knotPrimary = new THREE.Mesh(
    new THREE.TorusKnotGeometry(0.92, 0.22, 128, 18, 2, 3),
    makeGlowMat(0x00f0ff, 0.82, true)
  );
  const knotBloom = new THREE.Mesh(
    new THREE.TorusKnotGeometry(0.92, 0.25, 96, 12, 2, 3),
    makeGlowMat(0x0088ff, 0.16, true)
  );
  group.add(knotPrimary, knotBloom);

  const icoCage = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.52, 1),
    makeGlowMat(0x1e90ff, 0.42, true)
  );
  const octCage = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.82, 0),
    makeGlowMat(0xff00aa, 0.36, true)
  );
  group.add(icoCage, octCage);

  const ringConfigs = [
    { radius: 2.05, tube: 0.015, color: 0x00f0ff, opacity: 0.78, tiltX: Math.PI / 2.4, tiltZ: 0.25, speed: 0.7 },
    { radius: 2.26, tube: 0.012, color: 0x3b82f6, opacity: 0.65, tiltX: -Math.PI / 3.1, tiltZ: -0.6, speed: -0.55 },
    { radius: 2.46, tube: 0.01, color: 0xff00aa, opacity: 0.5, tiltX: Math.PI / 5, tiltZ: 1.05, speed: 0.4 },
  ];

  const rings = ringConfigs.map((cfg) => {
    const ringPivot = new THREE.Group();
    ringPivot.rotation.set(cfg.tiltX, 0, cfg.tiltZ);

    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(cfg.radius, cfg.tube, 8, 96),
      makeGlowMat(cfg.color, cfg.opacity, false)
    );
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(cfg.radius, cfg.tube * 3.2, 8, 72),
      makeGlowMat(cfg.color, cfg.opacity * 0.22, false)
    );
    ringPivot.add(torus, halo);

    const pipGeo = new THREE.OctahedronGeometry(0.055, 0);
    const pipMat = makeGlowMat(0xffffff, 0.9, false);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const pip = new THREE.Mesh(pipGeo, pipMat);
      pip.position.set(Math.cos(a) * cfg.radius, Math.sin(a) * cfg.radius, 0);
      ringPivot.add(pip);
    }

    group.add(ringPivot);
    return { pivot: ringPivot, speed: cfg.speed };
  });

  return {
    group,
    update(dt, elapsed, explodeFactor) {
      const boost = 1 + explodeFactor * 1.8;

      innerCore.scale.setScalar(1 + Math.sin(elapsed * 4.0) * 0.08 + explodeFactor * 0.35);
      innerWire.rotation.y -= dt * 1.1 * boost;
      innerWire.rotation.x += dt * 0.6 * boost;

      knotPrimary.rotation.x += dt * 0.45 * boost;
      knotPrimary.rotation.y += dt * 0.65 * boost;
      knotBloom.rotation.copy(knotPrimary.rotation);
      knotPrimary.scale.setScalar(1 + explodeFactor * 0.22);
      knotBloom.scale.setScalar(1 + explodeFactor * 0.26);

      icoCage.rotation.y -= dt * 0.38 * boost;
      icoCage.rotation.z += dt * 0.22 * boost;
      icoCage.scale.setScalar(1 + explodeFactor * 0.38);

      octCage.rotation.x -= dt * 0.28 * boost;
      octCage.rotation.y += dt * 0.32 * boost;
      octCage.scale.setScalar(1 + explodeFactor * 0.52);

      for (const r of rings) {
        r.pivot.rotation.z += dt * r.speed * boost;
        r.pivot.scale.setScalar(1 + explodeFactor * 0.3);
      }
    },
  };
}

// ============================================================================
// 3. EXPLODED CAD (Mechanical assembly separating along normal vectors)
// ============================================================================
function createExplodedCAD() {
  const group = new THREE.Group();
  const parts = [];

  const ambient = new THREE.AmbientLight(0x16324a, 1.4);
  const keyLight = new THREE.DirectionalLight(0x00f0ff, 2.2);
  keyLight.position.set(4, 5, 5);
  const rimLight = new THREE.DirectionalLight(0xff00aa, 1.6);
  rimLight.position.set(-5, -3, -4);
  group.add(ambient, keyLight, rimLight);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x0d1b2a,
    metalness: 0.78,
    roughness: 0.28,
    emissive: 0x002633,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.92,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x0b253a,
    metalness: 0.85,
    roughness: 0.2,
    emissive: 0x005577,
    emissiveIntensity: 0.65,
    transparent: true,
    opacity: 0.94,
  });

  const edgeMat = new THREE.LineBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.88,
  });

  const magentaEdgeMat = new THREE.LineBasicMaterial({
    color: 0xff2bb5,
    transparent: true,
    opacity: 0.75,
  });

  function addCadPart(geometry, material, edgeMaterial, basePos, normalDir, explodeDistance) {
    const holder = new THREE.Group();
    const mesh = new THREE.Mesh(geometry, material);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 18), edgeMaterial);
    holder.add(mesh, edges);

    holder.position.copy(basePos);
    holder.userData.basePos = basePos.clone();
    holder.userData.normalDir = normalDir.clone().normalize();
    holder.userData.explodeDistance = explodeDistance;
    group.add(holder);
    parts.push(holder);
    return holder;
  }

  const shaft = addCadPart(
    new THREE.CylinderGeometry(0.28, 0.28, 2.3, 16),
    accentMat,
    edgeMat,
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 1, 0),
    0
  );

  addCadPart(
    new THREE.CylinderGeometry(0.62, 0.48, 0.28, 12),
    hullMat,
    edgeMat,
    new THREE.Vector3(0, 0.72, 0),
    new THREE.Vector3(0, 1, 0),
    1.15
  );
  addCadPart(
    new THREE.CylinderGeometry(0.48, 0.62, 0.28, 12),
    hullMat,
    edgeMat,
    new THREE.Vector3(0, -0.72, 0),
    new THREE.Vector3(0, -1, 0),
    1.15
  );

  addCadPart(
    new THREE.CylinderGeometry(0.2, 0.36, 0.25, 8),
    accentMat,
    magentaEdgeMat,
    new THREE.Vector3(0, 1.15, 0),
    new THREE.Vector3(0, 1, 0),
    1.75
  );
  addCadPart(
    new THREE.CylinderGeometry(0.36, 0.2, 0.25, 8),
    accentMat,
    magentaEdgeMat,
    new THREE.Vector3(0, -1.15, 0),
    new THREE.Vector3(0, -1, 0),
    1.75
  );

  const upperRing = addCadPart(
    new THREE.TorusGeometry(0.95, 0.09, 8, 24),
    hullMat,
    edgeMat,
    new THREE.Vector3(0, 0.24, 0),
    new THREE.Vector3(0, 1, 0),
    0.7
  );
  upperRing.rotation.x = Math.PI / 2;

  const lowerRing = addCadPart(
    new THREE.TorusGeometry(0.95, 0.09, 8, 24),
    hullMat,
    edgeMat,
    new THREE.Vector3(0, -0.24, 0),
    new THREE.Vector3(0, -1, 0),
    0.7
  );
  lowerRing.rotation.x = Math.PI / 2;

  const gearCount = 8;
  for (let i = 0; i < gearCount; i++) {
    const a = (i / gearCount) * Math.PI * 2;
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const tooth = addCadPart(
      new THREE.BoxGeometry(0.28, 0.36, 0.24),
      accentMat,
      edgeMat,
      dir.clone().multiplyScalar(1.08),
      dir,
      1.35
    );
    tooth.rotation.y = -a;
  }

  const podCount = 6;
  for (let i = 0; i < podCount; i++) {
    const a = (i / podCount) * Math.PI * 2 + Math.PI / 6;
    const ySign = i % 2 === 0 ? 1 : -1;
    const dir = new THREE.Vector3(Math.cos(a), ySign * 0.45, Math.sin(a)).normalize();
    const pod = addCadPart(
      new THREE.BoxGeometry(0.38, 0.24, 0.46),
      hullMat,
      magentaEdgeMat,
      dir.clone().multiplyScalar(1.38),
      dir,
      1.6
    );
    pod.lookAt(dir.clone().multiplyScalar(3));
  }

  return {
    group,
    update(dt, _elapsed, explodeFactor) {
      shaft.rotation.y += dt * 0.55;
      for (const part of parts) {
        const { basePos, normalDir, explodeDistance } = part.userData;
        if (explodeDistance > 0) {
          part.position.copy(basePos).addScaledVector(normalDir, explodeFactor * explodeDistance);
        }
      }
    },
  };
}

// ============================================================================
// 4. CUSTOM STL HOLOGRAM VIEWER
// ============================================================================
function createCustomSTL(geometry) {
  const group = new THREE.Group();

  geometry.computeBoundingBox();
  geometry.center();
  geometry.computeVertexNormals();

  const box = geometry.boundingBox;
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const fitScale = 2.65 / maxDim;

  const modelHolder = new THREE.Group();
  modelHolder.scale.setScalar(fitScale);

  const holoMat = new THREE.MeshBasicMaterial({
    color: 0x0099ff,
    transparent: true,
    opacity: 0.13,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const wireMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    wireframe: true,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const holoMesh = new THREE.Mesh(geometry, holoMat);
  const wireMesh = new THREE.Mesh(geometry, wireMat);
  modelHolder.add(holoMesh, wireMesh);

  const posAttr = geometry.getAttribute('position');
  if (posAttr && posAttr.count <= 120000) {
    const edgeGeo = new THREE.EdgesGeometry(geometry, 22);
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x66f7ff,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    modelHolder.add(new THREE.LineSegments(edgeGeo, edgeMat));
  }

  group.add(modelHolder);

  const scanRing = new THREE.Mesh(
    new THREE.RingGeometry(1.78, 1.81, 96),
    new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  scanRing.rotation.x = Math.PI / 2;
  scanRing.position.y = -1.35;
  group.add(scanRing);

  return {
    group,
    update(dt, _elapsed, explodeFactor) {
      scanRing.rotation.z += dt * 0.45;
      wireMesh.scale.setScalar(1 + explodeFactor * 0.08);
    },
  };
}

// ============================================================================
// Mode Transition & Disposal Controller
// ============================================================================
const MODE_BUILDERS = {
  particle: createParticleCore,
  wireframe: createWireframeReactor,
  cad: createExplodedCAD,
  stark: createStarkGauntlet,
};

export function createModeController(parentGroup, renderer, scene, camera) {
  let currentKey = null;
  let activeEntry = null;
  const outgoingEntries = [];

  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

  function activateBuilt(key, built) {
    currentKey = key;

    if (activeEntry) {
      outgoingEntries.push(activeEntry);
    }

    built.group.scale.setScalar(0.72);
    setGroupOpacity(built.group, 0);
    parentGroup.add(built.group);

    renderer.compile(scene, camera);

    activeEntry = {
      key,
      group: built.group,
      update: built.update,
      transition: 0,
    };
  }

  function switchMode(modeKey) {
    if (modeKey === currentKey || !MODE_BUILDERS[modeKey]) return;
    activateBuilt(modeKey, MODE_BUILDERS[modeKey]());
  }

  function loadCustomSTL(geometry) {
    activateBuilt('stl', createCustomSTL(geometry));
  }

  function update(dt, elapsed, explodeFactor, shockwave = 0, waveFront = 0, handTelemetry = null) {
    if (activeEntry) {
      if (activeEntry.transition < 1) {
        activeEntry.transition = Math.min(1, activeEntry.transition + dt * 4.2);
        const eased = easeOutCubic(activeEntry.transition);
        activeEntry.group.scale.setScalar(0.72 + 0.28 * eased);
        setGroupOpacity(activeEntry.group, eased);
      }
      activeEntry.update(dt, elapsed, explodeFactor, shockwave, waveFront, handTelemetry);
    }

    for (let i = outgoingEntries.length - 1; i >= 0; i--) {
      const entry = outgoingEntries[i];
      entry.transition = Math.max(0, entry.transition - dt * 5.2);
      const eased = easeOutCubic(entry.transition);
      entry.group.scale.setScalar(0.72 + 0.28 * eased);
      setGroupOpacity(entry.group, eased);

      if (entry.transition <= 0) {
        entry.group.visible = false;
        parentGroup.remove(entry.group);
        disposeGroup(entry.group);
        outgoingEntries.splice(i, 1);
      }
    }
  }

  return { switchMode, loadCustomSTL, update };
}
