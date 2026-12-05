# AEGIS-SHM (`StrStat`) // Edge Structural Health & Seismic Hazard Monitor

[![ESP32](https://img.shields.io/badge/Hardware-ESP32-000000?style=for-the-badge&logo=espressif&logoColor=white)](https://www.espressif.com/)
[![TinyML](https://img.shields.io/badge/Edge%20AI-TinyML%20MLP-10B981?style=for-the-badge&logo=tensorflow&logoColor=white)](esp32/esp32.ino)
[![React 19](https://img.shields.io/badge/Frontend-React%2019%20%2B%20TypeScript-38BDF8?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/3D%20Twin-Three.js%20%2B%20R3F-111827?style=for-the-badge&logo=three.js&logoColor=white)](https://threejs.org/)
[![Vite](https://img.shields.io/badge/Build-Vite%206-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B?style=for-the-badge)](LICENSE)

**AEGIS-SHM** (`StrStat`) is a cyber-physical **Structural Health Monitoring (SHM)**, seismic vibration analysis, and active/passive damping evaluation platform. It pairs an **ESP32** microcontroller and **MPU-6050** 6-DoF IMU running real-time FFT and on-device TinyML inference with a dark-mode **React + Three.js** SCADA dashboard and 3D Digital Twin.

### Mechanical Engineering Principles Demonstrated

- **Structural Dynamics & Harmonic Resonance:** Models single- and multi-degree-of-freedom lateral frame response ($m\ddot{x} + c\dot{x} + kx = F(t)$) and tracks **Dynamic Magnification Factor (DMF)** peaks when excitation frequency approaches the natural frequency ($f_n \approx 3.2\text{--}4.0\text{ Hz}$).
- **Inter-Story Drift & Code Compliance:** Computes dynamic inertial sway plus geometric tilt displacement across a 5-story cantilever shear frame ($\Delta_i = u_i - u_{i-1}$) and evaluates drift ratio against the **IS 1893:2016 / ASCE 7** elastic limit ($0.004$ / $0.4\%$).
- **Stiffness Degradation ($\Delta f$):** Tracks downward resonant frequency shift relative to a $f_0 = 4.0\text{ Hz}$ baseline to flag structural fatigue or loss of lateral stiffness ($\ge 15\%$ shift).
- **Tuned Mass Damper (TMD) & Base Isolation Evaluation:** Quantifies attenuation in Peak Ground Acceleration ($\text{PGA} = \max(0, \|\mathbf{a}\| - 1.0g)$), Modified Mercalli Intensity (**MMI I–X**), spectral peak amplitude, and inter-story drift between un-damped and damped structural configurations.

---

## Key Features

- **3D Digital Twin (`src/components/DigitalTwinViewer.tsx`)**
  - Interactive Three.js / React Three Fiber 5-story braced structural tower with real-time pitch/roll interpolation, progressive inter-story lateral shear deformation, dynamic ground-shake grid, camera presets (`ISO`, `FRONT`, `TOP`, `RESET`), and stress-indexed shading (`NOMINAL`, `ELEVATED`, `CRITICAL`).
- **Resonance Spectrum — FFT Domain (`src/components/ResonanceSpectrum.tsx`)**
  - Live $0.0\text{--}25.0\text{ Hz}$ Nyquist frequency-domain analyzer fed by the ESP32's 64-sample Hamming-windowed FFT, displaying dominant excitation frequency ($f_{\text{exc}}$), resonant drift ($\Delta\%$), peak spectral magnitude, and $1.0\text{--}8.0\text{ Hz}$ structural hazard band highlighting.
- **Tri-Axial SCADA Oscilloscope (`src/components/TelemetryGraph.tsx`)**
  - 50 Hz IMU acquisition (`esp32/esp32.ino`) streamed over WebSocket (`20 Hz` / `50 ms` broadcast) into a 60-sample rolling oscilloscope with per-axis channel toggles (`X`, `Y`, `Z`), dynamic Z-axis gravity isolation ($a_{z,\text{dyn}} = a_z - 1.0g$) vs. raw mode, instantaneous PGA ($g$), and live MMI classification.
- **TinyML On-Device Inference (`src/components/InferenceCard.tsx` & `esp32/esp32.ino`)**
  - Embedded 5-feature Multi-Layer Perceptron (`Dense(5 -> 8, ReLU) -> Dense(8 -> 1, Sigmoid)`) executing on the ESP32 (TFLite Micro telemetry pipeline) with cycle latency readout and 3-tier hazard classification: `NOMINAL` ($\le 0.40$), `RESONANCE_WARNING` ($0.40\text{--}0.70$), and `SEISMIC_EVENT` ($> 0.70$).
- **Safety Actuator & Trip Interface (`src/components/ActuatorStatus.tsx`)**
  - Automated fail-safe deployment of the barrier relay/motor driver (`GPIO 23`) and audible alarm buzzer (`GPIO 19`) upon seismic breach, paired with manual WebSocket overrides and a **mute-latch** (`siren_muted`) that prevents incoming breach packets from re-triggering the siren until the event clears or `TARE / ZERO` is pressed.
- **Incident Flight Recorder & Replay (`src/components/IncidentReplayModal.tsx` & `src/hooks/useEspTelemetry.ts`)**
  - Automatically buffers a 15-second seismogram (up to 750 samples) upon `SEISMIC_EVENT`, with frame-by-frame timeline scrubbing, $1\times / 2\times$ playback into the 3D Twin and oscilloscope, and `.csv` export.
- **Strict Watchdog & Synthetic Simulation Profiles (`src/App.tsx`)**
  - 1500 ms telemetry watchdog drops status to `OFFLINE` on packet loss; includes built-in excitation vectors (`RESONANCE_SWEEP`, `EL_CENTRO_1940`, `STIFFNESS_DRIFT`, `FOUNDATION_SETTLEMENT`) for hardware-free demonstrations.

---

## Tech Stack

| Layer | Technologies & Libraries |
| :--- | :--- |
| **Frontend UI** | React `19.0.0`, TypeScript `5.7.2`, Vite `6.0.7`, Tailwind CSS `3.4.17`, Lucide React `1.16.0` |
| **3D Visualization & Charts** | Three.js `0.186.1`, `@react-three/fiber` `9.8.1`, Recharts `3.10.1`, Custom SVG SCADA Oscilloscope & FFT Analyzer |
| **Firmware (`esp32/esp32.ino`)** | Arduino C++, `WiFi`, `Wire`, `AsyncTCP`, `ESPAsyncWebServer`, `ArduinoJson`, `arduinoFFT`, `Adafruit_MPU6050`, `Adafruit_Sensor`, Custom C++ TinyML MLP (`5 -> 8 -> 1`) |
| **Hardware** | ESP32 development board, MPU-6050 6-DoF Accelerometer/Gyroscope ($\pm 4g$, $\pm 500^\circ/\text{s}$, $21\text{ Hz}$ DLPF), Relay / Motor Driver module, Piezo Buzzer, Onboard Status LED |

---

## Hardware & Pinout

All pin assignments are defined in [`esp32/esp32.ino`](esp32/esp32.ino):

| Component / Signal | ESP32 Pin | Firmware Constant / Bus | Direction & Electrical Notes |
| :--- | :--- | :--- | :--- |
| **MPU-6050 `SDA`** | `GPIO 21` | `Wire.begin(21, 22)` | I2C Data |
| **MPU-6050 `SCL`** | `GPIO 22` | `Wire.begin(21, 22)` | I2C Clock |
| **Relay / Motor Driver** | `GPIO 23` | `RELAY_ACTUATOR_PIN` | Digital `OUTPUT`, Active `HIGH` (deploys barrier / drives actuator) |
| **Audible Alarm Buzzer** | `GPIO 19` | `BUZZER_PIN` | Digital `OUTPUT`, Active `HIGH` |
| **Status LED** | `GPIO 2` | `STATUS_LED_PIN` | Digital `OUTPUT` (blinks at 200 ms if MPU-6050 init fails; solid `HIGH` when ready) |
| **Power & Reference** | `3V3` / `GND` | Common Rail | Power MPU-6050 from `3.3V`; share common `GND` across ESP32, MPU-6050, relay/driver, and buzzer |

---

## Getting Started (Installation & Setup)

### 1. Flash the ESP32 Firmware

1. Open [`esp32/esp32.ino`](esp32/esp32.ino) in **Arduino IDE** (or PlatformIO).
2. Install the required Arduino libraries:
   - `Adafruit MPU6050`
   - `Adafruit Unified Sensor`
   - `ArduinoJson`
   - `arduinoFFT`
   - `ESPAsyncWebServer`
   - `AsyncTCP`
3. Set your local Wi-Fi credentials in `esp32/esp32.ino`:
   ```cpp
   const char *WIFI_SSID = "YOUR_WIFI_SSID";
   const char *WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
   ```
4. Select your ESP32 board and serial port, then upload the sketch.
5. Open the **Serial Monitor** at `115200` baud and record the printed IP address (`[WiFi] ESP32 IP Address: ...`).

### 2. Run the Web Dashboard Locally

```bash
# Clone the repository
git clone https://github.com/AdityaBanavali/StrStat.git
cd StrStat

# Install dependencies
npm install

# Start the Vite development server
npm run dev
```

Or use the helper script:

```bash
./dev.sh
```

Open `http://localhost:5173` in your browser. To create a production build:

```bash
npm run build
npm run preview
```

---

## Demo & Usage

### 1. Connecting to the ESP32 Node
1. Ensure your workstation and the ESP32 are on the same Wi-Fi network.
2. Enter the ESP32's IP address (e.g., `192.168.1.42` or `http://192.168.4.1`) in the **`NODE:`** input in the top command bar.
3. Click **`CONNECT`** (toggleable) to open the WebSocket stream at `ws://<ESP32_IP>/ws`. The header badge switches to **`ONLINE // LIVE`** and displays live round-trip latency (`RTT`).
4. *(Optional)* For offline testing without hardware, click **`MOCK DATA`** or select a profile from the **`VECTOR:`** menu (`RESONANCE_SWEEP`, `EL_CENTRO_1940`, `STIFFNESS_DRIFT`, `FOUNDATION_SETTLEMENT`).

### 2. Zeroing with Tare / Calibration
1. Mount the MPU-6050 on the structural frame and allow the rig to settle at static rest.
2. Click **`TARE / ZERO`** in the header bar (`calibrateTare`). This captures the current `(ax, ay, az - 1.0)` bias and static `(pitch, roll)` mounting offset into `localStorage` (`aegis_imu_tare_offset`), zeroing the 3D Digital Twin and oscilloscope datum without altering dynamic gravity compensation.
3. Click the reset icon beside **`TARED [ZERO]`** (`resetTare`) at any time to clear stored offsets. Pressing **`TARE / ZERO`** also clears any active siren mute-latch.

### 3. Comparing Un-Damped vs. Damped Structural Responses
1. **Un-Damped Baseline Run:** Excite the bare test frame (no Tuned Mass Damper / base isolation) at or near its natural frequency ($3.2\text{--}4.0\text{ Hz}$). Record the peak `PGA (g)`, `MMI` tier, `IS 1893` inter-story drift ratio on the 3D Digital Twin, `Peak Magnitude` on the Resonance Spectrum, and TinyML `Anomaly Score`. If `anomaly_score > 0.70` triggers a `SEISMIC_EVENT`, the 15-second **Incident Flight Recorder** captures the run—click **`EXPORT CSV`** or **`OPEN REPLAY`** to inspect frame-by-frame.
2. **Damped / Isolated Run:** Engage your Tuned Mass Damper (TMD), diagonal cross-bracing, or base-isolation mount, click **`TARE / ZERO`** if static tilt changed, and apply the same excitation sweep.
3. **Evaluate Attenuation:** Compare the damped telemetry and exported `.csv` against the baseline to verify reductions in resonant peak amplitude, dynamic magnification, inter-story drift ratio ($< 0.004$ elastic compliance), and TinyML hazard state.
4. **Actuator & Siren Control:** Use **`PHYSICAL BARRIER`** and **`PIEZO ACOUSTIC ALARM`** controls in the Safety Actuator panel to test relay/solenoid actuation (`GPIO 23`) or silence the buzzer (`GPIO 19`) via the mute-latch during sustained testing.

---

## License

Licensed under the **MIT License**. See [`LICENSE`](LICENSE) for details.
