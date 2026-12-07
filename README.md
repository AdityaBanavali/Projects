# Projects

A collection of engineering, hardware, and interactive 3D web projects.

## Repository Index

| Project | Description | Stack | Directory |
| :--- | :--- | :--- | :--- |
| **AetherHand** | Webcam hand-tracking & gesture-controlled 3D holographic viewport with `.STL` model loading and mouse fallback | Three.js, MediaPipe Hands, Vanilla JS, HTML/CSS | [`AetherHand/`](AetherHand/) |
| **StrStat (`AEGIS-SHM`)** | Cyber-physical Structural Health Monitoring (SHM) & seismic hazard platform with real-time FFT, on-device TinyML, and a 3D Digital Twin | ESP32, MPU-6050, TinyML, React 19, TypeScript, Three.js, Vite | [`StrStat/`](StrStat/) |

---

## Projects

### 1. [AetherHand](AetherHand/)
Real-time 3D holographic visualization viewport driven by **MediaPipe Hands** optical gesture tracking (`ORBIT`, `PINCH`, `EXPLODE`, `DUAL`) with automatic/toggleable mouse fallback.

- **Visualization Modes:** `Particle Core`, `Wireframe Reactor`, `Exploded CAD`, `STARK ARM`, plus drag-and-drop / file-picker `.STL` hologram loading.
- **Post-Processing & HUD:** Three.js `EffectComposer` with `UnrealBloomPass`, live FPS/gesture telemetry HUD, clean recording toggle (`H`), view reset (`R`), and PIP webcam landmark overlay.
- **Run locally:**
  ```bash
  cd AetherHand
  ./dev.sh
  ```
  Serves at `http://localhost:8080` via `python3 -m http.server`.

### 2. [StrStat (`AEGIS-SHM`)](StrStat/)
Edge Structural Health & Seismic Hazard Monitor pairing an **ESP32 + MPU-6050** IMU running 50 Hz acquisition, 64-sample FFT, and an embedded TinyML MLP (`Dense(5 -> 8, ReLU) -> Dense(8 -> 1, Sigmoid)`) with a React + Three.js SCADA dashboard.

- **Features:** 5-story 3D Digital Twin (`IS 1893:2016` / `ASCE 7` inter-story drift evaluation), $0.0\text{--}25.0\text{ Hz}$ resonance spectrum analyzer, tri-axial oscilloscope, safety relay/buzzer actuator controls, 15-second incident flight recorder with `.csv` export, and offline synthetic excitation profiles.
- **Run locally:**
  ```bash
  cd StrStat
  ./dev.sh
  ```
  Or manually with `npm install && npm run dev` (serves on Vite at `http://localhost:5173`). Flash [`StrStat/esp32/esp32.ino`](StrStat/esp32/esp32.ino) for live hardware telemetry.

---

## Structure

```text
Projects/
├── AetherHand/   # Gesture-controlled 3D hologram & STL viewer
├── StrStat/      # ESP32 + TinyML structural health & seismic monitor
└── README.md
```
