# AetherHand // Gesture-Controlled 3D Holographic Viewport

[![Three.js](https://img.shields.io/badge/3D%20Engine-Three.js%20r170-00F0FF?style=for-the-badge&logo=three.js&logoColor=white)](https://threejs.org/)
[![MediaPipe](https://img.shields.io/badge/Tracking-MediaPipe%20Hands-FF00AA?style=for-the-badge)](https://developers.google.com/mediapipe/solutions/vision/hand_landmarker)
[![Vanilla JS](https://img.shields.io/badge/Runtime-ES%20Modules%20(Zero%20Build)-10B981?style=for-the-badge&logo=javascript&logoColor=white)](app.js)

**AetherHand** (`v0.3`) is a zero-build, browser-based **3D holographic visualization viewport** controlled in real time by **MediaPipe Hands** optical gesture tracking. It combines a custom **Three.js + UnrealBloom** post-processing pipeline, GPU particle shaders, normal-vector exploded CAD assemblies, an articulated 5-finger Stark Gauntlet rig, drag-and-drop `.STL` hologram inspection, and automatic mouse fallback.

---

## Key Features & Visualization Modes

All visualization modes are managed by `createModeController` in [`modes.js`](modes.js) with cubic ease-out transitions (`0.72` $\to$ `1.0` scale and opacity fade), `renderer.compile()` pre-warming, and full GPU geometry/material disposal (`disposeGroup`) on exit.

### 1. Particle Core (`particle`)
- **10,500 GPU-animated particles** (`28%` spherical core, `72%` 3-arm spiral galaxy) rendered with additive blending in a custom GLSL `ShaderMaterial`.
- **Differential Swirl & Radial Shockwave:** Vertex shader applies radius-dependent orbital swirl and propagates a Gaussian traveling wavefront (`uWaveFront`, `uShockwave`) outward before recoiling smoothly back into formation.
- **Fragment Glow:** Exponential point-sprite falloff with shockwave-boosted cyan/electric-blue/magenta gradients.

### 2. Wireframe Reactor (`wireframe`)
- Multi-layered additive holographic containment core built from nested `IcosahedronGeometry`, dual `TorusKnotGeometry` meshes, an `OctahedronGeometry` outer cage, and three tilted `TorusGeometry` orbital rings studded with octahedral pips.
- Rotation rates and layer expansion respond dynamically to the current `explodeFactor`.

### 3. Exploded CAD (`cad`)
- Physically lit mechanical assembly (`MeshStandardMaterial` + `EdgesGeometry`) comprising a rotating central shaft, upper/lower tapered collars and end caps, dual torus rings, 8 radial gear teeth, and 6 angled peripheral pods.
- Each component stores a `basePos`, normalized `normalDir`, and `explodeDistance`, separating cleanly along its assembly normal vector during `PINCH`, `DUAL`, or `EXPLODE` states.

### 4. STARK ARM (`stark` — [`starkGauntlet.js`](starkGauntlet.js))
- Full articulated holographic gauntlet with:
  - **Forearm & Wrist:** Inner wireframe core, 2 circumferential tiers of 6 tapered armor plates, and 3 counter-rotating wrist actuator rings.
  - **Palm & Repulsor Arc Reactor:** Front/back armor plates, knuckle guards, multi-ring spinning repulsor core, and an expanding energy pulse ring that charges up on an open palm.
  - **5 Articulated Segmented Fingers:** Thumb, index, middle, ring, and pinky assemblies—each with 3 kinematic pivots (`basePivot`, `midPivot`, `tipPivot`)—driven live by per-finger curl telemetry.
  - **Dynamic CAD Leader Lines:** When exploded, `registerExplodable` updates world-to-local `THREE.Line` leader tethers linking every separated armor plate back to its structural anchor.

### 5. Custom `.STL` Hologram Viewer (`stl`)
- Drag-and-drop any `.stl` file onto the viewport (or click **`LOAD STL`**) to parse binary/ASCII meshes via `STLLoader`.
- Automatically centers geometry, computes vertex normals, normalizes scale to `2.65` units based on the bounding box, and renders an additive translucent fill, wireframe overlay, sharp edge lines (for meshes $\le 120{,}000$ vertices), and a rotating base scan ring.

---

## Gesture Physics & Tracking Pipeline

Configured in [`app.js`](app.js) using **MediaPipe Hands** (`maxNumHands: 2`, `modelComplexity: 1`, `minDetectionConfidence: 0.65`, `minTrackingConfidence: 0.6`).

### Normalization & Damped Kinematics
- Hand metrics are normalized by `palmSize = max(dist(wrist, middleMCP), 0.05)` so gesture thresholds remain invariant to camera distance.
- Raw palm coordinates and dual-hand distances are smoothed (`lerp` factor `0.25`), while object rotation, scale, camera parallax, and explode state use frame-rate-independent exponential damping:
  $$\alpha = 1 - e^{-\lambda\,\Delta t}$$

### Single-Hand Gestures
| Gesture | Trigger / Landmark Logic | 3D Viewport Effect |
| :--- | :--- | :--- |
| **`ORBIT`** | Open hand moving across frame | Smoothly rotates object (`rotX`, `rotY`) and shifts subtle camera parallax |
| **`PINCH`** | $\text{dist}(\text{thumbTip}, \text{indexTip}) / \text{palmSize} < 0.34$ | Anchors `pinchAnchor`; vertical drag scales (`0.45`–`2.2`), displacement drives CAD/Stark explosion (`0`–`1.45`) |
| **`EXPLODE`** | Closed fist $\to$ open hand, or rapid wide spread ($\text{spreadRatio} > 1.48$, $\Delta > 0.22$) | Fires an `850 ms` radial shockwave pulse across shaders and assemblies |
| **`IDLE`** | Closed fist or no hands detected | Holds position (locks Stark armor into compact combat lock); idle auto-rotates when no hand is present |

### Dual-Hand Control (`DUAL`)
- When 2 hands are visible, inter-palm distance maps directly to model scale (`0.45`–`2.4`) and CAD/Stark explosion (`0`–`1.45`), while the midpoint drives rotation and parallax.
- The bottom-right **Optical Tracker** PIP renders dual cyan/magenta skeletons connected by gradient energy tethers between palms (`9`), thumbs (`4`), and index tips (`8`) with a pulsing midpoint core.

### Live 5-Finger Telemetry (`STARK ARM`)
- `fingerCurl3D` combines 3D vector dot-product joint bending (`MCP -> PIP -> TIP`) with normalized wrist-to-tip vs. wrist-to-MCP distance ratios to output `[0, 1]` curl values for all five fingers.
- Wrist orientation (`rotX`, `rotY`, `rotZ`) is derived from palm 2D tilt (`atan2`) and MediaPipe landmark depth (`z`) differences.

---

## Controls & Mouse Fallback

If no webcam is detected (or permission is denied), AetherHand automatically enters **Mouse Mode** (can also be toggled anytime with `M` or **`MOUSE MODE`**).

| Input / Shortcut | Action |
| :--- | :--- |
| **Pointer Drag** *(Mouse Mode)* | Orbit 3D object (`ORBIT`) |
| **Pointer Move** *(Mouse Mode)* | Subtle camera parallax |
| **Mouse Wheel** *(Mouse Mode)* | Zoom scale (`PINCH`) + proportional CAD / Stark Arm explosion |
| **`Space`** *(Mouse Mode)* | Trigger radial shockwave burst |
| **`Double-Click`** *(Mouse Mode)* | Toggle latched exploded state |
| **`H` / `HUD: ON`** | Toggle Clean Recording Mode (hides all HUD overlays) |
| **`R` / `RESET VIEW`** | Reset rotation, scale, parallax, shockwave, and explode state |
| **`M` / `MOUSE MODE`** | Switch between Webcam tracking and Mouse Mode |

---

## Rendering & Post-Processing Stack

- **Renderer:** `THREE.WebGLRenderer` with `ACESFilmicToneMapping` (exposure `1.08`), `FogExp2(0x05070a, 0.065)`, pixel ratio capped at `1.75`.
- **Post-Processing:** `EffectComposer` $\to$ `RenderPass` $\to$ `UnrealBloomPass` (`strength: 0.45`, `radius: 0.25`, `threshold: 0.65`) $\to$ `OutputPass`.
- **Dependencies:** Loaded via ES `importmap` (`three@0.170.0`) and CDN (`@mediapipe/hands`) in [`index.html`](index.html)—no `npm install` or bundler required.

---

## Getting Started

Run the local development server (performs syntax checks via `node --check` if Node.js is available, opens the browser, and serves on port `8080`):

```bash
cd AetherHand
./dev.sh
```

To use a custom port:

```bash
PORT=3000 ./dev.sh
```

Or serve manually with any static HTTP server:

```bash
cd AetherHand
python3 -m http.server 8080
```

Then open `http://localhost:8080` and grant webcam access (or use Mouse Mode).

---

## File Structure

```text
AetherHand/
├── index.html          # Viewport layout, HUD, mode switcher, PIP & CDN importmap
├── styles.css          # Dark cyan/void glassmorphic HUD styling & clean-mode transitions
├── app.js              # Three.js scene, UnrealBloom composer, MediaPipe Hands & gesture engine
├── modes.js            # Particle Core, Wireframe Reactor, Exploded CAD, STL loader & transitions
├── starkGauntlet.js    # Articulated 5-finger holographic Stark Arm & CAD leader-line rig
└── dev.sh              # Syntax check + Python static server launcher (default :8080)
```
