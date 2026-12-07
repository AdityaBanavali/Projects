import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { createModeController } from './modes.js';

const GESTURES = {
  IDLE: 'IDLE',
  ORBIT: 'ORBIT',
  PINCH: 'PINCH',
  EXPLODE: 'EXPLODE',
  DUAL: 'DUAL',
};

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

const FINGERTIPS = new Set([4, 8, 12, 16, 20]);
const DEFAULT_ROT_X = 0.25;
const DEFAULT_ROT_Y = 0.4;

// DOM Elements
const sceneCanvas = document.getElementById('scene-canvas');
const videoEl = document.getElementById('webcam-video');
const landmarkCanvas = document.getElementById('landmark-canvas');
const landmarkCtx = landmarkCanvas.getContext('2d');

const fpsValueEl = document.getElementById('fps-value');
const gestureValueEl = document.getElementById('gesture-value');
const inputModeValueEl = document.getElementById('input-mode-value');
const inputDotEl = document.getElementById('input-dot');
const pipStatusEl = document.getElementById('pip-status');
const mouseOverlayEl = document.getElementById('mouse-fallback-overlay');

const hudToggleBtn = document.getElementById('hud-toggle-btn');
const resetViewBtn = document.getElementById('reset-view-btn');
const inputToggleBtn = document.getElementById('input-toggle-btn');
const modeButtons = Array.from(document.querySelectorAll('.mode-btn'));
const loadStlBtn = document.getElementById('load-stl-btn');
const stlFileInput = document.getElementById('stl-file-input');
const dropOverlayEl = document.getElementById('drop-overlay');

// Application State
const state = {
  hudVisible: true,
  mouseMode: false,
  webcamAvailable: false,
  activeMode: 'wireframe',
  gesture: GESTURES.IDLE,
  targetRotX: DEFAULT_ROT_X,
  targetRotY: DEFAULT_ROT_Y,
  targetScale: 1,
  targetExplode: 0,
  targetParallaxX: 0,
  targetParallaxY: 0,
  smoothPalmX: 0.5,
  smoothPalmY: 0.5,
  smoothDualDist: 0.35,
  shockwave: 0,
  waveFront: 0,
  explodeBurstUntil: 0,
  explodeLatched: false,
  isDragging: false,
  lastPointer: { x: 0, y: 0 },
  mouseZoom: 1,
  spaceHeld: false,
  wasFist: false,
  wasWideSpread: false,
  prevSpread: 0,
  pinchAnchor: null,
  starkTelemetry: {
    handActive: false,
    wristX: 0,
    wristY: 0,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    fingerCurls: [0.16, 0.14, 0.14, 0.16, 0.2],
    isOpenPalm: false,
    isClosedFist: false,
    cadExplode: 0,
  },
};

// --- Three.js Scene Setup ---
const renderer = new THREE.WebGLRenderer({
  canvas: sceneCanvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x05070a, 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x05070a, 0.065);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 0, 5.8);

const composer = new EffectComposer(renderer);
composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
composer.setSize(window.innerWidth, window.innerHeight);

const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.45,
  0.25,
  0.65
);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

const coreGroup = new THREE.Group();
scene.add(coreGroup);

const stlLoader = new STLLoader();
const modeController = createModeController(coreGroup, renderer, scene, camera);

function applyVisualMode(mode) {
  state.activeMode = mode;
  modeButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  loadStlBtn.classList.remove('active');
  modeController.switchMode(mode);
}

async function handleSTLFile(file) {
  if (!file || !file.name.toLowerCase().endsWith('.stl')) return;
  try {
    const buffer = await file.arrayBuffer();
    const geometry = stlLoader.parse(buffer);
    state.activeMode = 'stl';
    modeButtons.forEach((btn) => btn.classList.remove('active'));
    loadStlBtn.classList.add('active');
    loadStlBtn.title = `Loaded: ${file.name}`;
    modeController.loadCustomSTL(geometry);
  } catch {
    // Ignore invalid STL binary/ASCII files
  }
}

// --- UI & HUD Controls ---
function updateInputUI() {
  if (state.mouseMode) {
    inputModeValueEl.textContent = 'MOUSE';
    inputDotEl.classList.add('mouse');
    inputToggleBtn.classList.add('active');
    inputToggleBtn.textContent = state.webcamAvailable ? 'USE WEBCAM' : 'MOUSE MODE';
    pipStatusEl.textContent = 'FALLBACK';
    mouseOverlayEl.classList.remove('hidden');
    clearLandmarkCanvas();
  } else {
    inputModeValueEl.textContent = 'WEBCAM';
    inputDotEl.classList.remove('mouse');
    inputToggleBtn.classList.remove('active');
    inputToggleBtn.textContent = 'MOUSE MODE';
    pipStatusEl.textContent = 'LIVE';
    mouseOverlayEl.classList.add('hidden');
  }
}

function setGesture(gesture) {
  if (state.gesture !== gesture) {
    state.gesture = gesture;
    gestureValueEl.textContent = gesture;
  }
}

function toggleCleanRecordingMode() {
  state.hudVisible = !state.hudVisible;
  document.body.classList.toggle('hud-hidden', !state.hudVisible);
  hudToggleBtn.textContent = state.hudVisible ? 'HUD: ON' : 'HUD: OFF';
}

function resetView() {
  state.targetRotX = DEFAULT_ROT_X;
  state.targetRotY = DEFAULT_ROT_Y;
  state.targetScale = 1;
  state.targetExplode = 0;
  state.targetParallaxX = 0;
  state.targetParallaxY = 0;
  state.explodeLatched = false;
  state.mouseZoom = 1;
  state.shockwave = 0;
  state.waveFront = 0;
  state.explodeBurstUntil = 0;
  state.pinchAnchor = null;
  setGesture(GESTURES.IDLE);
}

function triggerShockwave() {
  state.shockwave = 1;
  state.waveFront = 0;
  state.explodeBurstUntil = performance.now() + 850;
  state.targetExplode = 1;
  setGesture(GESTURES.EXPLODE);
}

hudToggleBtn.addEventListener('click', toggleCleanRecordingMode);
resetViewBtn.addEventListener('click', resetView);

inputToggleBtn.addEventListener('click', () => {
  if (!state.webcamAvailable && state.mouseMode) {
    initWebcam();
    return;
  }
  state.mouseMode = !state.mouseMode;
  state.explodeLatched = false;
  state.targetExplode = 0;
  state.pinchAnchor = null;
  setGesture(GESTURES.IDLE);
  updateInputUI();
});

modeButtons.forEach((btn) => {
  btn.addEventListener('click', () => applyVisualMode(btn.dataset.mode));
});

loadStlBtn.addEventListener('click', () => stlFileInput.click());
stlFileInput.addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (file) handleSTLFile(file);
  stlFileInput.value = '';
});

let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  dropOverlayEl.classList.remove('hidden');
});
window.addEventListener('dragover', (e) => {
  e.preventDefault();
});
window.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlayEl.classList.add('hidden');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlayEl.classList.add('hidden');
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (file) handleSTLFile(file);
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') {
    toggleCleanRecordingMode();
  } else if (e.key === 'r' || e.key === 'R') {
    resetView();
  } else if (e.key === 'm' || e.key === 'M') {
    inputToggleBtn.click();
  } else if (e.code === 'Space' && state.mouseMode) {
    e.preventDefault();
    if (!state.spaceHeld) {
      state.spaceHeld = true;
      triggerShockwave();
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' && state.mouseMode) {
    state.spaceHeld = false;
    state.targetExplode = state.explodeLatched ? 1 : 0;
    setGesture(state.explodeLatched ? GESTURES.EXPLODE : (state.isDragging ? GESTURES.ORBIT : GESTURES.IDLE));
  }
});

// --- Mouse Mode Fallback & Parallax ---
sceneCanvas.addEventListener('pointerdown', (e) => {
  if (!state.mouseMode) return;
  state.isDragging = true;
  state.lastPointer = { x: e.clientX, y: e.clientY };
  setGesture(GESTURES.ORBIT);
});

window.addEventListener('pointermove', (e) => {
  if (!state.mouseMode) return;
  // Subtle camera parallax in Mouse Mode
  const nx = (e.clientX / window.innerWidth - 0.5) * 2;
  const ny = (e.clientY / window.innerHeight - 0.5) * 2;
  state.targetParallaxX = nx * 0.42;
  state.targetParallaxY = -ny * 0.28;

  if (!state.isDragging) return;
  const dx = e.clientX - state.lastPointer.x;
  const dy = e.clientY - state.lastPointer.y;
  state.lastPointer = { x: e.clientX, y: e.clientY };
  state.targetRotY += dx * 0.008;
  state.targetRotX += dy * 0.008;
});

window.addEventListener('pointerup', () => {
  if (!state.mouseMode) return;
  state.isDragging = false;
  if (!state.spaceHeld && !state.explodeLatched) setGesture(GESTURES.IDLE);
});

sceneCanvas.addEventListener('dblclick', () => {
  if (!state.mouseMode) return;
  state.explodeLatched = !state.explodeLatched;
  if (state.explodeLatched) {
    triggerShockwave();
  } else {
    state.targetExplode = 0;
    setGesture(GESTURES.IDLE);
  }
});

sceneCanvas.addEventListener(
  'wheel',
  (e) => {
    if (!state.mouseMode) return;
    e.preventDefault();
    state.mouseZoom = THREE.MathUtils.clamp(state.mouseZoom - e.deltaY * 0.001, 0.45, 2.2);
    state.targetScale = state.mouseZoom;
    if (state.activeMode === 'cad' || state.activeMode === 'stark') {
      state.targetExplode = THREE.MathUtils.clamp((state.mouseZoom - 0.8) * 1.15, 0, 1.4);
    }
    setGesture(GESTURES.PINCH);
    clearTimeout(sceneCanvas._wheelTimer);
    sceneCanvas._wheelTimer = setTimeout(() => {
      if (state.mouseMode && !state.isDragging && !state.spaceHeld && !state.explodeLatched) {
        setGesture(GESTURES.IDLE);
      }
    }, 350);
  },
  { passive: false }
);

// --- 2D Landmark Drawing ---
function clearLandmarkCanvas() {
  landmarkCtx.clearRect(0, 0, landmarkCanvas.width, landmarkCanvas.height);
}

function drawSingleSkeleton(landmarks, w, h, strokeColor) {
  landmarkCtx.save();
  landmarkCtx.strokeStyle = strokeColor;
  landmarkCtx.lineWidth = 1.6;
  landmarkCtx.shadowColor = strokeColor;
  landmarkCtx.shadowBlur = 10;

  for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
    const a = landmarks[startIdx];
    const b = landmarks[endIdx];
    landmarkCtx.beginPath();
    landmarkCtx.moveTo(a.x * w, a.y * h);
    landmarkCtx.lineTo(b.x * w, b.y * h);
    landmarkCtx.stroke();
  }

  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    const x = lm.x * w;
    const y = lm.y * h;
    const radius = FINGERTIPS.has(i) ? 3.5 : 2.3;

    landmarkCtx.beginPath();
    landmarkCtx.arc(x, y, radius, 0, Math.PI * 2);
    landmarkCtx.fillStyle = FINGERTIPS.has(i) ? '#ffffff' : strokeColor;
    landmarkCtx.fill();
  }

  landmarkCtx.restore();
}

function drawEnergyTethers(handA, handB, w, h) {
  const pairs = [
    { idx: 9, width: 2.2, alpha: 0.95 },
    { idx: 4, width: 1.2, alpha: 0.55 },
    { idx: 8, width: 1.2, alpha: 0.55 },
  ];

  landmarkCtx.save();
  for (const { idx, width, alpha } of pairs) {
    const a = handA[idx];
    const b = handB[idx];
    const ax = a.x * w;
    const ay = a.y * h;
    const bx = b.x * w;
    const by = b.y * h;

    const grad = landmarkCtx.createLinearGradient(ax, ay, bx, by);
    grad.addColorStop(0, `rgba(0, 240, 255, ${alpha})`);
    grad.addColorStop(0.5, `rgba(255, 255, 255, ${alpha})`);
    grad.addColorStop(1, `rgba(255, 0, 170, ${alpha})`);

    landmarkCtx.strokeStyle = grad;
    landmarkCtx.lineWidth = width;
    landmarkCtx.shadowColor = '#00f0ff';
    landmarkCtx.shadowBlur = 14;
    landmarkCtx.beginPath();
    landmarkCtx.moveTo(ax, ay);
    landmarkCtx.lineTo(bx, by);
    landmarkCtx.stroke();
  }

  // Energy core node at midpoint between both palms
  const mx = ((handA[9].x + handB[9].x) * 0.5) * w;
  const my = ((handA[9].y + handB[9].y) * 0.5) * h;
  const pulse = 4 + Math.sin(performance.now() * 0.012) * 1.5;

  landmarkCtx.beginPath();
  landmarkCtx.arc(mx, my, pulse, 0, Math.PI * 2);
  landmarkCtx.fillStyle = '#ffffff';
  landmarkCtx.shadowColor = '#ff00aa';
  landmarkCtx.shadowBlur = 16;
  landmarkCtx.fill();
  landmarkCtx.restore();
}

function drawLandmarks(handsList) {
  const rect = landmarkCanvas.getBoundingClientRect();
  const w = Math.max(1, Math.floor(rect.width));
  const h = Math.max(1, Math.floor(rect.height));
  if (landmarkCanvas.width !== w || landmarkCanvas.height !== h) {
    landmarkCanvas.width = w;
    landmarkCanvas.height = h;
  }

  landmarkCtx.clearRect(0, 0, w, h);
  if (!handsList || handsList.length === 0) return;

  drawSingleSkeleton(handsList[0], w, h, 'rgba(0, 240, 255, 0.9)');
  if (handsList.length >= 2) {
    drawSingleSkeleton(handsList[1], w, h, 'rgba(255, 43, 181, 0.88)');
    drawEnergyTethers(handsList[0], handsList[1], w, h);
  }
}

// --- Gesture Physics & MediaPipe Hand Control ---
function dist2D(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function analyzeHand(landmarks) {
  const wrist = landmarks[0];
  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];
  const palmCenter = {
    x: (landmarks[0].x + landmarks[9].x) * 0.5,
    y: (landmarks[0].y + landmarks[9].y) * 0.5,
  };

  const palmSize = Math.max(dist2D(wrist, landmarks[9]), 0.05);
  const pinchRatio = dist2D(thumbTip, indexTip) / palmSize;
  const spreadRatio = dist2D(thumbTip, landmarks[20]) / palmSize;

  const indexOpen = dist2D(wrist, landmarks[8]) > dist2D(wrist, landmarks[6]) * 1.1;
  const middleOpen = dist2D(wrist, landmarks[12]) > dist2D(wrist, landmarks[10]) * 1.1;
  const ringOpen = dist2D(wrist, landmarks[16]) > dist2D(wrist, landmarks[14]) * 1.1;
  const pinkyOpen = dist2D(wrist, landmarks[20]) > dist2D(wrist, landmarks[18]) * 1.1;

  const isFist = !indexOpen && !middleOpen && !ringOpen && !pinkyOpen;
  const isOpenHand = indexOpen && middleOpen && ringOpen && pinkyOpen;
  const isWideSpread = isOpenHand && spreadRatio > 1.48;
  const isPinch = pinchRatio < 0.34;

  return { palmCenter, isFist, isOpenHand, isWideSpread, isPinch, spreadRatio };
}

function fingerCurl3D(landmarks, mcpIdx, pipIdx, tipIdx) {
  const wrist = landmarks[0];
  const mcp = landmarks[mcpIdx];
  const pip = landmarks[pipIdx];
  const tip = landmarks[tipIdx];

  const v1x = pip.x - mcp.x;
  const v1y = pip.y - mcp.y;
  const v1z = (pip.z || 0) - (mcp.z || 0);
  const v2x = tip.x - pip.x;
  const v2y = tip.y - pip.y;
  const v2z = (tip.z || 0) - (pip.z || 0);

  const len1 = Math.hypot(v1x, v1y, v1z) || 0.001;
  const len2 = Math.hypot(v2x, v2y, v2z) || 0.001;
  const cos = (v1x * v2x + v1y * v2y + v1z * v2z) / (len1 * len2);
  const angleCurl = THREE.MathUtils.clamp((0.88 - cos) / 1.35, 0, 1);

  const ratio = dist2D(wrist, tip) / Math.max(dist2D(wrist, mcp), 0.03);
  const ratioCurl = THREE.MathUtils.clamp((1.78 - ratio) / 0.85, 0, 1);
  return Math.max(angleCurl, ratioCurl);
}

function updateStarkTelemetry(landmarks, analysis, cadExplodeOverride = null) {
  const wrist = landmarks[0];
  const palmSize = Math.max(dist2D(wrist, landmarks[9]), 0.05);
  const thumbDist = dist2D(landmarks[4], landmarks[17]) / palmSize;
  const thumbCurl = THREE.MathUtils.clamp((1.12 - thumbDist) / 0.62, 0, 1);

  const curls = [
    thumbCurl,
    fingerCurl3D(landmarks, 5, 6, 8),
    fingerCurl3D(landmarks, 9, 10, 12),
    fingerCurl3D(landmarks, 13, 14, 16),
    fingerCurl3D(landmarks, 17, 18, 20),
  ];

  const vx = landmarks[0].x - landmarks[9].x;
  const vy = landmarks[0].y - landmarks[9].y;
  const rotZ = THREE.MathUtils.clamp(-Math.atan2(vx, vy), -1.1, 1.1);
  const rotY =
    (0.5 - state.smoothPalmX) * 0.75 +
    THREE.MathUtils.clamp(((landmarks[5].z || 0) - (landmarks[17].z || 0)) * 3.2, -0.7, 0.7);
  const rotX =
    (state.smoothPalmY - 0.5) * 0.55 +
    THREE.MathUtils.clamp(((landmarks[9].z || 0) - (landmarks[0].z || 0)) * 3.2, -0.6, 0.6);

  const st = state.starkTelemetry;
  st.handActive = true;
  st.wristX = (0.5 - state.smoothPalmX) * 2.1;
  st.wristY = (0.5 - state.smoothPalmY) * 1.4;
  st.rotX = rotX;
  st.rotY = rotY;
  st.rotZ = rotZ;
  st.fingerCurls = curls;
  st.isOpenPalm = analysis.isOpenHand;
  st.isClosedFist = analysis.isFist;
  st.cadExplode = cadExplodeOverride !== null ? cadExplodeOverride : (analysis.isPinch ? state.targetExplode : 0);
}

function applyHandControls(landmarks) {
  const now = performance.now();
  const analysis = analyzeHand(landmarks);
  const { palmCenter, isFist, isOpenHand, isWideSpread, isPinch, spreadRatio } = analysis;

  // Smooth raw palm coordinates to eliminate landmark jitter
  state.smoothPalmX = THREE.MathUtils.lerp(state.smoothPalmX, palmCenter.x, 0.25);
  state.smoothPalmY = THREE.MathUtils.lerp(state.smoothPalmY, palmCenter.y, 0.25);

  // Subtle camera parallax driven by smoothed palm position
  state.targetParallaxX = (0.5 - state.smoothPalmX) * 0.85;
  state.targetParallaxY = (0.5 - state.smoothPalmY) * 0.55;

  const spreadVelocity = spreadRatio - state.prevSpread;
  state.prevSpread = spreadRatio;

  // 1. Closed Fist -> Open Hand (or rapid Spread) triggers radial shockwave
  if ((state.wasFist && isOpenHand) || (!state.wasWideSpread && isWideSpread && spreadVelocity > 0.22)) {
    triggerShockwave();
  }
  state.wasFist = isFist;
  state.wasWideSpread = isWideSpread;

  if (now < state.explodeBurstUntil) {
    state.pinchAnchor = null;
    if (state.activeMode === 'stark') {
      state.targetRotX = 0;
      state.targetRotY = 0;
      updateStarkTelemetry(landmarks, analysis, 0);
    }
    setGesture(GESTURES.EXPLODE);
    return;
  }

  // 2. Pinch: scale object up/down & in Exploded CAD / Stark Arm pull parts apart proportionally
  if (isPinch) {
    if (!state.pinchAnchor) {
      state.pinchAnchor = {
        x: state.smoothPalmX,
        y: state.smoothPalmY,
        baseScale: state.targetScale,
        baseExplode: state.targetExplode,
      };
    }

    const dx = state.smoothPalmX - state.pinchAnchor.x;
    const dy = state.pinchAnchor.y - state.smoothPalmY;
    const displacement = Math.hypot(dx, dy);

    state.targetScale = THREE.MathUtils.clamp(state.pinchAnchor.baseScale + dy * 2.8, 0.45, 2.2);
    if (state.activeMode === 'cad' || state.activeMode === 'stark') {
      state.targetExplode = THREE.MathUtils.clamp(state.pinchAnchor.baseExplode + displacement * 4.5, 0, 1.45);
    } else {
      state.targetExplode = 0;
    }

    if (state.activeMode === 'stark') {
      state.targetRotX = 0;
      state.targetRotY = 0;
      updateStarkTelemetry(landmarks, analysis, state.targetExplode);
    }

    setGesture(GESTURES.PINCH);
    return;
  }

  state.pinchAnchor = null;

  // 3. Closed Fist holds position ready to trigger shockwave (or locks Stark armor)
  if (isFist) {
    state.targetExplode = 0;
    if (state.activeMode === 'stark') {
      state.targetRotX = 0;
      state.targetRotY = 0;
      updateStarkTelemetry(landmarks, analysis, 0);
    }
    setGesture(GESTURES.IDLE);
    return;
  }

  // 4. Open Palm + Hand Movement smoothly orbits/rotates (or drives Stark Gauntlet directly)
  if (state.activeMode === 'stark') {
    state.targetRotX = 0;
    state.targetRotY = 0;
    state.targetExplode = 0;
    updateStarkTelemetry(landmarks, analysis, 0);
  } else {
    const normX = (0.5 - state.smoothPalmX) * 2;
    const normY = (state.smoothPalmY - 0.5) * 2;
    state.targetRotY = normX * Math.PI * 1.15;
    state.targetRotX = normY * Math.PI * 0.72;
    if (state.activeMode !== 'cad') {
      state.targetExplode = 0;
    }
  }
  setGesture(GESTURES.ORBIT);
}

function applyDualHandControls(handA, handB) {
  const palmA = {
    x: (handA[0].x + handA[9].x) * 0.5,
    y: (handA[0].y + handA[9].y) * 0.5,
  };
  const palmB = {
    x: (handB[0].x + handB[9].x) * 0.5,
    y: (handB[0].y + handB[9].y) * 0.5,
  };

  const dualDist = dist2D(palmA, palmB);
  const midX = (palmA.x + palmB.x) * 0.5;
  const midY = (palmA.y + palmB.y) * 0.5;

  state.smoothDualDist = THREE.MathUtils.lerp(state.smoothDualDist, dualDist, 0.25);
  state.smoothPalmX = THREE.MathUtils.lerp(state.smoothPalmX, midX, 0.25);
  state.smoothPalmY = THREE.MathUtils.lerp(state.smoothPalmY, midY, 0.25);

  state.targetScale = THREE.MathUtils.clamp(0.45 + state.smoothDualDist * 2.4, 0.45, 2.4);
  state.targetExplode = THREE.MathUtils.clamp((state.smoothDualDist - 0.22) * 2.1, 0, 1.45);

  if (state.activeMode === 'stark') {
    state.targetRotX = 0;
    state.targetRotY = 0;
    updateStarkTelemetry(handA, analyzeHand(handA), state.targetExplode);
  } else {
    const normX = (0.5 - state.smoothPalmX) * 2;
    const normY = (state.smoothPalmY - 0.5) * 2;
    state.targetRotY = normX * Math.PI * 0.95;
    state.targetRotX = normY * Math.PI * 0.6;
  }

  state.targetParallaxX = (0.5 - state.smoothPalmX) * 0.9;
  state.targetParallaxY = (0.5 - state.smoothPalmY) * 0.6;

  state.pinchAnchor = null;
  state.wasFist = false;
  state.wasWideSpread = false;
  setGesture(GESTURES.DUAL);
}

// --- MediaPipe Hands Initialization ---
let hands = null;
let trackingBusy = false;

function setupMediaPipe() {
  if (!window.Hands) {
    return null;
  }
  const instance = new window.Hands({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
  });
  instance.setOptions({
    maxNumHands: 2,
    modelComplexity: 1,
    minDetectionConfidence: 0.65,
    minTrackingConfidence: 0.6,
  });
  instance.onResults((results) => {
    if (state.mouseMode) return;
    const detectedHands = results.multiHandLandmarks || [];
    if (detectedHands.length >= 2) {
      drawLandmarks(detectedHands);
      applyDualHandControls(detectedHands[0], detectedHands[1]);
    } else if (detectedHands.length === 1) {
      drawLandmarks(detectedHands);
      applyHandControls(detectedHands[0]);
    } else {
      clearLandmarkCanvas();
      state.wasFist = false;
      state.wasWideSpread = false;
      state.pinchAnchor = null;
      state.starkTelemetry.handActive = false;
      state.targetParallaxX = 0;
      state.targetParallaxY = 0;
      if (performance.now() >= state.explodeBurstUntil) {
        state.targetExplode = 0;
        setGesture(GESTURES.IDLE);
      }
    }
  });
  return instance;
}

async function initWebcam() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    state.webcamAvailable = false;
    state.mouseMode = true;
    updateInputUI();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });
    videoEl.srcObject = stream;
    await videoEl.play();
    if (!hands) hands = setupMediaPipe();
    state.webcamAvailable = true;
    state.mouseMode = false;
    updateInputUI();
    pumpWebcamFrame();
  } catch {
    state.webcamAvailable = false;
    state.mouseMode = true;
    updateInputUI();
  }
}

async function pumpWebcamFrame() {
  if (!state.mouseMode && hands && videoEl.readyState >= 2 && !trackingBusy) {
    trackingBusy = true;
    try {
      await hands.send({ image: videoEl });
    } catch {
      // Ignore transient frame errors
    } finally {
      trackingBusy = false;
    }
  }
  if (state.webcamAvailable) {
    requestAnimationFrame(pumpWebcamFrame);
  }
}

// --- Render Loop & Damped Physics ---
let frameCount = 0;
let lastFpsUpdate = performance.now();
let lastFrameTime = performance.now();
let currentExplode = 0;

const dampFactor = (lambda, dt) => 1 - Math.exp(-lambda * dt);

function animate(now) {
  requestAnimationFrame(animate);

  const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
  lastFrameTime = now;
  const totalSec = now * 0.001;

  frameCount++;
  const elapsed = now - lastFpsUpdate;
  if (elapsed >= 400) {
    const fps = Math.round((frameCount * 1000) / elapsed);
    fpsValueEl.textContent = String(fps).padStart(2, '0');
    frameCount = 0;
    lastFpsUpdate = now;
  }

  if (state.gesture === GESTURES.IDLE) {
    state.targetRotY += dt * 0.28;
  }

  // Decay radial shockwave smoothly back into formation
  if (state.shockwave > 0.001) {
    state.waveFront = Math.min(1.35, state.waveFront + dt * 1.45);
    state.shockwave = THREE.MathUtils.lerp(state.shockwave, 0, dampFactor(2.4, dt));
  } else {
    state.shockwave = 0;
  }

  if (now >= state.explodeBurstUntil && state.gesture === GESTURES.EXPLODE && !state.spaceHeld && !state.explodeLatched) {
    state.targetExplode = 0;
    setGesture(GESTURES.IDLE);
  }

  // Weighty, damped object transforms
  const rotAlpha = dampFactor(6.5, dt);
  coreGroup.rotation.x = THREE.MathUtils.lerp(coreGroup.rotation.x, state.targetRotX, rotAlpha);
  coreGroup.rotation.y = THREE.MathUtils.lerp(coreGroup.rotation.y, state.targetRotY, rotAlpha);

  const nextScale = THREE.MathUtils.lerp(coreGroup.scale.x, state.targetScale, dampFactor(7.2, dt));
  coreGroup.scale.setScalar(nextScale);

  // Subtle camera parallax
  const camAlpha = dampFactor(4.5, dt);
  camera.position.x = THREE.MathUtils.lerp(camera.position.x, state.targetParallaxX, camAlpha);
  camera.position.y = THREE.MathUtils.lerp(camera.position.y, state.targetParallaxY, camAlpha);
  camera.lookAt(0, 0, 0);

  currentExplode = THREE.MathUtils.lerp(currentExplode, state.targetExplode, dampFactor(5.8, dt));
  const telemetry = state.mouseMode ? null : state.starkTelemetry;
  modeController.update(dt, totalSec, currentExplode, state.shockwave, state.waveFront, telemetry);

  composer.render();
}

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.resolution.set(w, h);
});

// Boot
applyVisualMode('wireframe');
initWebcam();
requestAnimationFrame(animate);
