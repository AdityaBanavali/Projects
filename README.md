# Projects

A collection of engineering, hardware, and interactive 3D web projects. Each project directory contains its own detailed `README.md` covering architecture, setup, and file structure.

## Repository Index

| Project | Description | Stack | Docs |
| :--- | :--- | :--- | :--- |
| **AetherHand** | Webcam hand-tracking & gesture-controlled 3D holographic viewport with `.STL` model loading and mouse fallback | Three.js `r170`, MediaPipe Hands, Vanilla JS, HTML/CSS | [`AetherHand/README.md`](AetherHand/README.md) |
| **StrStat (`AEGIS-SHM`)** | Cyber-physical Structural Health Monitoring (SHM) & seismic hazard platform with real-time FFT, on-device TinyML, and a 3D Digital Twin | ESP32, MPU-6050, TinyML, React 19, TypeScript, Three.js, Vite | [`StrStat/README.md`](StrStat/README.md) |
| **SimuTrace** | Browser-based Arduino / AVR microcontroller & circuit simulator with Web Worker emulation, logic analyzer, ERC, and schematic/BOM views | `avr8js`, React 19, TypeScript, Vite, Monaco Editor, FastAPI, Docker (`arduino-cli`) | [`simutrace/README.md`](simutrace/README.md) · [`ARCHITECTURE.md`](simutrace/ARCHITECTURE.md) |

---

## Projects

### 1. [AetherHand](AetherHand/)
Zero-build, browser-based 3D holographic visualization viewport driven by **MediaPipe Hands** optical gesture tracking (`ORBIT`, `PINCH`, `EXPLODE`, `DUAL`) with automatic/toggleable mouse fallback.

- **How it works:** [`app.js`](AetherHand/app.js) runs the Three.js `EffectComposer` + `UnrealBloomPass` render loop and normalizes MediaPipe 21-landmark hand telemetry by palm size with exponential damping; [`modes.js`](AetherHand/modes.js) manages mode switching (`Particle Core` GLSL shader, `Wireframe Reactor`, `Exploded CAD`, and drag-and-drop `.STL` hologram loading); [`starkGauntlet.js`](AetherHand/starkGauntlet.js) drives the articulated 5-finger Stark Arm rig and CAD leader lines.
- **Documentation:** [`AetherHand/README.md`](AetherHand/README.md)
- **Run locally:**
  ```bash
  cd AetherHand
  ./dev.sh
  ```
  Serves at `http://localhost:8080` via `python3 -m http.server`.

### 2. [StrStat (`AEGIS-SHM`)](StrStat/)
Edge Structural Health & Seismic Hazard Monitor pairing an **ESP32 + MPU-6050** IMU running 50 Hz acquisition, 64-sample Hamming-windowed FFT, and an embedded TinyML MLP (`Dense(5 -> 8, ReLU) -> Dense(8 -> 1, Sigmoid)`) with a React + Three.js SCADA dashboard.

- **How it works:** [`StrStat/esp32/esp32.ino`](StrStat/esp32/esp32.ino) samples the IMU over I2C, computes the $0\text{--}25\text{ Hz}$ FFT and TinyML hazard score, trips fail-safe GPIO relay/buzzer outputs, and broadcasts telemetry over WebSockets at 20 Hz. The frontend ([`useEspTelemetry.ts`](StrStat/src/hooks/useEspTelemetry.ts), [`structuralMath.ts`](StrStat/src/utils/structuralMath.ts)) computes PGA, MMI, `IS 1893:2016` / `ASCE 7` inter-story drift, and resonant frequency shift across a 5-story 3D Digital Twin, oscilloscope, 15s flight recorder (`.csv` export), and [`api/send-alert.ts`](StrStat/api/send-alert.ts) email alerts.
- **Documentation:** [`StrStat/README.md`](StrStat/README.md)
- **Run locally:**
  ```bash
  cd StrStat
  ./dev.sh
  ```
  Or manually with `npm install && npm run dev` (serves on Vite at `http://localhost:5173`). Flash [`StrStat/esp32/esp32.ino`](StrStat/esp32/esp32.ino) for live hardware telemetry.

### 3. [SimuTrace](simutrace/)
Browser-based electronics and AVR microcontroller simulator running `avr8js` inside a dedicated Web Worker (`16 MHz` clock, `16 ms` batched UI sync) paired with a sandboxed **FastAPI + Docker (`arduino-cli`)** sketch compiler.

- **How it works:** [`backend/app/compiler.py`](simutrace/backend/app/compiler.py) compiles `.ino` sketches with `arduino-cli` (`arduino:avr:uno`), caches `.hex` artifacts via SHA-256, and extracts `avr-objdump` line-to-PC mappings for source-level debugging. [`sim.worker.ts`](simutrace/frontend/src/worker/sim.worker.ts) executes AVR instructions, timers, ADC, USART0, and TWI (I2C) off the main thread while [`netlist.ts`](simutrace/frontend/src/engine/netlist.ts), [`peripherals.ts`](simutrace/frontend/src/engine/peripherals.ts), and [`erc.ts`](simutrace/frontend/src/engine/erc.ts) resolve conductive nets, drive interactive components, and enforce electrical rule checks alongside a logic analyzer, auto-wiring, schematic/BOM views, and WebSerial bridge.
- **Documentation:** [`simutrace/README.md`](simutrace/README.md) · [`simutrace/ARCHITECTURE.md`](simutrace/ARCHITECTURE.md) · [`simutrace/frontend/README.md`](simutrace/frontend/README.md)
- **Run locally:**
  ```bash
  cd simutrace
  ./dev.sh
  ```
  Starts the FastAPI compiler backend via Docker (`http://localhost:8000`) and Vite frontend (`http://localhost:5173`).

---

## Structure

```text
Projects/
├── AetherHand/   # Gesture-controlled 3D hologram & STL viewer (AetherHand/README.md)
├── StrStat/      # ESP32 + TinyML structural health & seismic monitor (StrStat/README.md)
├── simutrace/    # Browser-based AVR circuit & microcontroller simulator (simutrace/README.md)
└── README.md
```
