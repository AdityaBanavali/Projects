# AEGIS-SHM (`StrStat`) // Edge Structural Health & Seismic Hazard Monitor

[![ESP32](https://img.shields.io/badge/Hardware-ESP32%20%2B%20MPU--6050-000000?style=for-the-badge&logo=espressif&logoColor=white)](https://www.espressif.com/)
[![TinyML](https://img.shields.io/badge/Edge%20AI-TinyML%20MLP-10B981?style=for-the-badge)](esp32/esp32.ino)
[![React 19](https://img.shields.io/badge/Frontend-React%2019%20%2B%20TypeScript-38BDF8?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/3D%20Twin-Three.js%20%2B%20R3F-111827?style=for-the-badge&logo=three.js&logoColor=white)](https://threejs.org/)
[![Vite](https://img.shields.io/badge/Build-Vite%206-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B?style=for-the-badge)](LICENSE)

**AEGIS-SHM (`StrStat`)** is a cyber-physical **Structural Health Monitoring (SHM)**, seismic vibration analysis, and damping evaluation platform. It pairs an **ESP32** microcontroller and **MPU-6050** 6-DoF IMU running real-time 50 Hz acquisition, Hamming-windowed FFT, and on-device TinyML inference with a dark-mode **React + Three.js** SCADA dashboard, 3D Digital Twin, hardware safety actuator controls, and automated incident alerting.

---

## System Architecture

```text
MPU-6050 IMU (I2C: SDA 21 / SCL 22, ±4g, 21 Hz DLPF)
   │  50 Hz Tri-Axial Acceleration + Pitch/Roll
   ▼
ESP32 Firmware (esp32/esp32.ino)
   ├─► 64-Sample Hamming-Windowed FFT (0–25 Hz Nyquist, arduinoFFT)
   ├─► On-Device TinyML MLP (Dense 5→8 ReLU → 8→1 Sigmoid)
   ├─► Fail-Safe GPIO Trip (Relay GPIO 23, Buzzer GPIO 19, LED GPIO 2)
   └─► AsyncWebSocket Broadcast @ 20 Hz (ws://<ESP32_IP>/ws)
          │
          ▼
React 19 + TypeScript SCADA Dashboard (src/App.tsx)
   ├─► Three.js 5-Story 3D Digital Twin (IS 1893 Drift + Shear Animation)
   ├─► Tri-Axial Oscilloscope & 0–25 Hz Resonance Spectrum Analyzer
   ├─► 15s Incident Flight Recorder, Replay Modal & CSV Export
   └─► Serverless Alert Webhook (/api/send-alert via Resend)
```

---

## Mechanical & Structural Engineering Concepts

All engineering calculations are implemented in [`src/utils/structuralMath.ts`](src/utils/structuralMath.ts), [`esp32/esp32.ino`](esp32/esp32.ino), and [`src/components/DigitalTwinViewer.tsx`](src/components/DigitalTwinViewer.tsx).

### 1. Gravity Compensation & Peak Ground Acceleration (PGA)
A stationary accelerometer always measures the $1.0g$ static gravitational vector. To isolate dynamic inertial excitation from static gravity:
- **Total Acceleration Norm:** $\|\mathbf{a}\| = \sqrt{a_x^2 + a_y^2 + a_z^2}$
- **Peak Ground Acceleration (`calculatePGA`):**
  $$\text{PGA} = \max\left(0,\ \sqrt{a_x^2 + a_y^2 + a_z^2} - 1.0\right)$$
- **Dynamic Z-Axis Isolation (`calculateDynamicZ`):** $a_{z,\text{dyn}} = a_z - 1.0g$, allowing the SCADA oscilloscope (`src/components/TelemetryGraph.tsx`) to toggle between raw gravity-biased readings and zero-centered dynamic vibration.

### 2. Modified Mercalli Intensity (MMI) Instrumental Scale
Instantaneous PGA is mapped (`mapPgaToMmi`) to the **USGS ShakeMap Instrumental MMI Scale (I–X)** to translate raw acceleration into physical structural impact tiers:

| MMI Tier | PGA Range ($g$) | Hazard Classification |
| :--- | :--- | :--- |
| **I** | $< 0.0017$ | Imperceptible |
| **II – III** | $0.0017 \text{ – } 0.014$ | Weak |
| **IV** | $0.014 \text{ – } 0.039$ | Light |
| **V** | $0.039 \text{ – } 0.092$ | Moderate |
| **VI** | $0.092 \text{ – } 0.18$ | Strong |
| **VII** | $0.18 \text{ – } 0.34$ | Very Strong |
| **VIII** | $0.34 \text{ – } 0.65$ | Severe |
| **IX** | $0.65 \text{ – } 1.24$ | Violent |
| **X** | $\ge 1.24$ | Extreme |

### 3. Multi-Story Shear Frame Kinematics & Inter-Story Drift (`IS 1893:2016` / `ASCE 7`)
Lateral seismic sway induces relative horizontal displacement between adjacent floor slabs ($\Delta_i = u_i - u_{i-1}$). `calculateInterStoryDrift` models combined dynamic and geometric lateral excursion over a scale story height of $h = 400\text{ mm}$ (`DEFAULT_STORY_HEIGHT_MM`):
- **Dynamic Inertial Sway Displacement** (from harmonic kinematics $\ddot{x} = -\omega^2 x$ with $\omega = 2\pi \max(f, 0.5)$ and $1g = 9810\text{ mm/s}^2$):
  $$\delta_{\text{dyn}} = \frac{\text{PGA} \cdot 9810}{(2\pi f)^2}$$
- **Geometric Tilt Displacement** (from combined pitch & roll $\theta = \sqrt{\text{pitch}^2 + \text{roll}^2}$):
  $$\delta_{\text{tilt}} = h \sin(\theta)$$
- **Inter-Story Drift Ratio & Code Limit:**
  $$\text{Drift Ratio} = \frac{\delta_{\text{dyn}} + \delta_{\text{tilt}}}{h}$$
  Evaluated against the **IS 1893:2016 / ASCE 7** elastic drift threshold of **$0.004$ ($0.4\%$)** (`IS1893_DRIFT_THRESHOLD`):
  - `< 0.004` → `PASS (Elastic Drift Nominal)`
  - `≥ 0.004` → `CRITICAL EXCURSION (Inelastic Drift Exceeded)`
- **3D Cantilever Mode Shape:** [`DigitalTwinViewer.tsx`](src/components/DigitalTwinViewer.tsx) animates a 5-story cross-braced frame where lateral floor displacement scales progressively with elevation via $((i + 1) / 5)^{1.4}$.

### 4. Modal Resonance & Frequency-Domain Spectral Analysis (FFT)
When ground or mechanical excitation frequency $f_{\text{exc}}$ approaches a structure's natural frequency $f_n$, the **Dynamic Magnification Factor (DMF)** spikes sharply in under-damped frames:
- The ESP32 samples dynamic acceleration magnitude at **$50\text{ Hz}$** into a **64-sample buffer** ($0.0\text{--}25.0\text{ Hz}$ Nyquist bandwidth, $\approx 0.78\text{ Hz}$ bin resolution), applies a **Hamming window** to suppress spectral leakage, and computes the forward FFT via `arduinoFFT` (`esp32/esp32.ino`).
- [`ResonanceSpectrum.tsx`](src/components/ResonanceSpectrum.tsx) highlights the **$1.0\text{--}8.0\text{ Hz}$** structural hazard band where low-to-mid-rise shear frames typically resonate.

### 5. Stiffness Degradation & Structural Fatigue ($\Delta f$)
For a structural frame modeled as a spring-mass oscillator, natural frequency depends directly on lateral stiffness $k$ and modal mass $m$:
$$f_n = \frac{1}{2\pi}\sqrt{\frac{k}{m}}$$
Loss of stiffness from joint loosening, cracking, or structural fatigue causes a measurable **downward shift in resonant frequency**. `calculateResonantFrequencyDrift` and `evaluateResonantFrequencyDrift` track percentage shift against the nominal baseline $f_0 = 4.0\text{ Hz}$ (`NOMINAL_BASELINE_FREQ_HZ`):
$$\Delta f\% = \frac{f_{\text{current}} - f_0}{f_0} \times 100$$
A shift of $|\Delta f\%| \ge 15\%$ triggers a resonant hazard flag.

### 6. Static Tilt, Foundation Settlement & Gravity-Vector Kinematics
Differential foundation settlement or plastic hinge tilting produces quasi-static angular deflection without sustained dynamic vibration. The firmware extracts pitch and roll from the 3-axis accelerometer gravity projection:
$$\text{pitch} = \operatorname{atan2}\left(-a_x,\ \sqrt{a_y^2 + a_z^2}\right) \cdot \frac{180}{\pi}, \qquad \text{roll} = \operatorname{atan2}(a_y, a_z) \cdot \frac{180}{\pi}$$
[`TiltVisualizer.tsx`](src/components/TiltVisualizer.tsx) plots this vector on a $\pm 15^\circ$ reticle with a $5^\circ$ safe-envelope boundary.

### 7. Sensor Datum Calibration (Tare) & Damping Evaluation
- **Datum Tare (`calibrateTare` / `applyTareOffset`):** Captures static mounting offsets $(a_x, a_y, a_z - 1.0g, \text{pitch}, \text{roll})$ into `localStorage` (`aegis_imu_tare_offset`) so inclined or imperfectly mounted rigs zero at $(0, 0, 1.0g)$ without corrupting dynamic gravity compensation.
- **Tuned Mass Damper (TMD) & Base Isolation Benchmarking:** Engineers can run an un-damped baseline frame against a TMD-equipped or base-isolated frame and compare `PGA`, `MMI`, `Peak Magnitude`, `Drift Ratio`, and exported `.csv` seismograms to quantify vibration attenuation.

---

## Edge AI & Dashboard Features

- **On-Device TinyML Inference (`esp32/esp32.ino`, `src/components/InferenceCard.tsx`)**
  - Executes a 2-layer Multi-Layer Perceptron (`Dense(5 -> 8, ReLU) -> Dense(8 -> 1, Sigmoid)`) directly on the ESP32 after every 64-sample FFT window.
  - **5 Normalized Inputs:** `[|net_accel|, |pitch| / 45°, |roll| / 45°, dominant_freq / 25 Hz, peak_fft_magnitude]`.
  - **3-Tier Classification:** `NOMINAL` ($\le 0.40$), `RESONANCE_WARNING` ($0.40\text{--}0.70$), `SEISMIC_EVENT` ($> 0.70$).
- **3D Digital Twin (`src/components/DigitalTwinViewer.tsx`)**
  - Interactive React Three Fiber 5-story braced steel/frame tower with camera presets (`ISO`, `FRONT`, `TOP`, `RESET`), oscillating ground-shake grid, and stress-indexed shading (`NOMINAL`, `ELEVATED`, `CRITICAL`).
- **Tri-Axial SCADA Oscilloscope (`src/components/TelemetryGraph.tsx`)**
  - 60-sample rolling SVG oscilloscope with per-axis toggles (`X`, `Y`, `Z`), `DYNAMIC` vs. `RAW` Z-axis modes, adjustable $\pm g$ scaling, instantaneous PGA, and MMI readout.
- **Safety Actuator & Mute-Latch (`src/components/ActuatorStatus.tsx`, `src/hooks/useEspTelemetry.ts`)**
  - Automatically drives `RELAY_ACTUATOR_PIN` (`GPIO 23`) and `BUZZER_PIN` (`GPIO 19`) upon `SEISMIC_EVENT`, with bidirectional WebSocket manual overrides (`toggle_actuator`, `siren_muted`, `buzzer_state`) and a mute-latch that prevents incoming breach packets from re-enabling the siren until the event clears or `TARE / ZERO` is pressed.
- **15-Second Incident Flight Recorder & Replay (`src/components/IncidentReplayModal.tsx`)**
  - Auto-captures a 15-second seismogram upon `SEISMIC_EVENT` with frame scrubbing, $1\times / 2\times$ playback into the 3D Twin and oscilloscope, and `.csv` export.
- **1500 ms Telemetry Watchdog & Synthetic Simulation Profiles (`src/App.tsx`)**
  - Drops status to `DISCONNECTED` after 1500 ms without packets (no stale/fake holdover).
  - Includes hardware-free simulation modes: `RESONANCE_SWEEP` ($3.2\text{ Hz}$ buildup), `EL_CENTRO_1940` (high-PGA seismic shock), `STIFFNESS_DRIFT` ($4.0 \to 2.8\text{ Hz}$ fatigue), and `FOUNDATION_SETTLEMENT` ($8^\circ$ static tilt).
- **Automated Email Alerting (`api/send-alert.ts`)**
  - Serverless `POST /api/send-alert` handler dispatches formatted HTML + plain-text seismic breach reports via the **Resend API** (with a 60-second cooldown latch per breach event).

---

## Hardware & Pinout

Defined in [`esp32/esp32.ino`](esp32/esp32.ino):

| Component / Signal | ESP32 Pin | Firmware Constant / Bus | Configuration & Notes |
| :--- | :--- | :--- | :--- |
| **MPU-6050 `SDA`** | `GPIO 21` | `Wire.begin(21, 22)` | I2C Data (`±4g`, `±500°/s`, `21 Hz` DLPF) |
| **MPU-6050 `SCL`** | `GPIO 22` | `Wire.begin(21, 22)` | I2C Clock |
| **Relay / Motor Driver** | `GPIO 23` | `RELAY_ACTUATOR_PIN` | Digital `OUTPUT`, Active `HIGH` (deploys barrier) |
| **Piezo Alarm Buzzer** | `GPIO 19` | `BUZZER_PIN` | Digital `OUTPUT`, Active `HIGH` |
| **Status LED** | `GPIO 2` | `STATUS_LED_PIN` | Digital `OUTPUT` (200 ms blink on MPU init error; solid `HIGH` when ready) |
| **Power & Ground** | `3V3` / `GND` | Common Rail | Power MPU-6050 at `3.3V`; share common `GND` across all peripherals |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend UI** | React `19.0.0`, TypeScript `5.7.2`, Vite `6.0.7`, Tailwind CSS `3.4.17`, Lucide React `1.16.0` |
| **3D Visualization & Charts** | Three.js `0.186.1`, `@react-three/fiber` `9.8.1`, Recharts `3.10.1`, Custom SVG Oscilloscope & FFT Spectrum |
| **Firmware** | Arduino C++, `WiFi`, `Wire`, `AsyncTCP`, `ESPAsyncWebServer`, `ArduinoJson`, `arduinoFFT`, `Adafruit_MPU6050`, `Adafruit_Sensor` |
| **Alerting API** | TypeScript serverless handler (`api/send-alert.ts`) + Resend REST API |

---

## Getting Started

### 1. Flash the ESP32 Firmware
1. Open [`esp32/esp32.ino`](esp32/esp32.ino) in **Arduino IDE** or **PlatformIO**.
2. Install required libraries: `Adafruit MPU6050`, `Adafruit Unified Sensor`, `ArduinoJson`, `arduinoFFT`, `ESPAsyncWebServer`, `AsyncTCP`.
3. Update your Wi-Fi credentials in `esp32/esp32.ino`:
   ```cpp
   const char *WIFI_SSID = "YOUR_WIFI_SSID";
   const char *WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
   ```
4. Upload to the ESP32 and check the Serial Monitor (`115200` baud) for `[WiFi] ESP32 IP Address: ...`.

### 2. Run the Web Dashboard
```bash
cd StrStat
./dev.sh
```
Or manually:
```bash
cd StrStat
npm install
npm run dev
```
Open `http://localhost:5173`. Production build:
```bash
npm run build
npm run preview
```

### 3. (Optional) Configure Email Alerts
Copy `.env.example` to `.env` in `StrStat/` when deploying with serverless API support (e.g. Vercel):
```env
RESEND_API_KEY=re_your_resend_api_key_here
# RESEND_FROM_EMAIL=AEGIS-SHM <alerts@yourdomain.com>
```

---

## Repository Structure

```text
StrStat/
├── api/
│   └── send-alert.ts              # Serverless Resend email breach alert endpoint
├── esp32/
│   └── esp32.ino                  # ESP32 MPU-6050 sampling, 64-pt FFT, TinyML MLP, WebSocket & GPIO control
├── src/
│   ├── components/
│   │   ├── ActuatorStatus.tsx     # Relay barrier & buzzer manual override controls
│   │   ├── ConnectionBar.tsx      # Node endpoint & link controls
│   │   ├── DigitalTwinViewer.tsx  # Three.js 5-story structural digital twin + IS 1893 badge
│   │   ├── EventLog.tsx           # Timestamped SCADA event log
│   │   ├── FrequencySpectrum.tsx  # Compact FFT spectrum panel
│   │   ├── IncidentReplayModal.tsx# 15s seismogram playback & CSV export modal
│   │   ├── InferenceCard.tsx      # TinyML anomaly score, latency & hazard tier card
│   │   ├── ResonanceSpectrum.tsx  # 0–25 Hz FFT analyzer with 1–8 Hz hazard band & Δf%
│   │   ├── TelemetryGraph.tsx     # Tri-axial SCADA oscilloscope (raw vs. dynamic Z)
│   │   └── TiltVisualizer.tsx     # ±15° pitch/roll reticle visualizer
│   ├── hooks/
│   │   └── useEspTelemetry.ts     # WebSocket client, watchdog, tare, replay, alert latch & sim profiles
│   ├── utils/
│   │   └── structuralMath.ts      # PGA, MMI, resonant drift, IS 1893 inter-story drift & tare math
│   ├── App.tsx                    # Main SCADA command center layout
│   ├── main.tsx                   # React entrypoint
│   └── types.ts                   # Shared TypeScript telemetry & replay interfaces
├── .env.example
├── dev.sh
├── index.html
├── LICENSE
├── package.json
└── vite.config.ts
```

---

## License

Licensed under the **MIT License**. See [`LICENSE`](LICENSE).
