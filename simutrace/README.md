# SimuTrace // Browser-Based AVR Electronics & MCU Simulator

**SimuTrace** is a browser-based microcontroller and circuit simulator combining **Web Worker AVR emulation (`avr8js`)**, a declarative JSON circuit workbench, interactive peripherals, an electrical rule check (ERC) engine, a live logic analyzer, and a **FastAPI + Docker (`arduino-cli`)** sketch compiler.

---

## System Architecture

```text
Monaco .ino Editor + Diagram JSON (frontend/src/App.tsx)
   │
   ├─► FastAPI Compiler API (backend/app/main.py, :8000)
   │      ├─► POST /api/compile  ──► arduino-cli (arduino:avr:uno) + SHA-256 LRU Cache + avr-objdump line_map
   │      └─► POST /api/autowire ──► Local Ollama (optional) / Deterministic Sketch Parser
   │
   └─► Web Worker Simulation (frontend/src/worker/sim.worker.ts @ 16 MHz)
          ├─► avr8js CPU, Timer0/1/2, AVRADC, AVRUSART (USART0), AVRTWI (I2C), Port B/C/D
          ├─► Signal Trackers (PWM, Tone, NeoPixel, HC-SR04 Echo, DHT22, Waveform Ring)
          └─► ~16 ms Batched UI Sync ──► Disjoint-Set Netlist + Peripherals + Logic Analyzer + Debugger
```

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for core architectural invariants and module layout.

---

## Key Features

- **Zero Main-Thread Emulation:** `avr8js` executes inside [`frontend/src/worker/sim.worker.ts`](frontend/src/worker/sim.worker.ts) at `16 MHz` (`16_000_000` Hz) and streams batched pin diffs, UART output, I2C display frames, and waveform samples every `16 ms`.
- **Sandboxed Sketch Compilation & Source Debugging:** [`backend/app/compiler.py`](backend/app/compiler.py) compiles `.ino` sketches for `arduino:avr:uno` (`10 s` timeout, `128`-entry SHA-256 LRU cache) with `-g` debug symbols and parses `avr-objdump -d -l` into a line-to-PC map (`line_map`) for Monaco editor breakpoints, `Continue`/`Step` execution, and live `PORTB`/`PORTC`/`PORTD`/`DDRB`/`PC`/`SP` register inspection ([`DebuggerBar.tsx`](frontend/src/components/DebuggerBar.tsx)).
- **Disjoint-Set Netlist & ERC Engine:** [`netlist.ts`](frontend/src/engine/netlist.ts) resolves conductive nets across wires, pushbuttons, and slide switches; [`erc.ts`](frontend/src/engine/erc.ts) flags short circuits (`5V`/`3.3V` to `GND`, halting simulation), LEDs missing current-limiting resistors, and floating digital `INPUT` pins.
- **Auto-Wire & Mismatch Detection:** [`backend/app/autowire.py`](backend/app/autowire.py) and [`autoWire.ts`](frontend/src/engine/autoWire.ts) infer circuit components and wiring from `pinMode`, `Servo.attach`, `tone`, and `analogRead` calls, with optional local Ollama support (`http://localhost:11434/api/generate`) and deterministic parser fallback.
- **Workbench, Schematic & BOM Views:** Interactive SVG Manhattan-routed breadboard canvas ([`CircuitCanvas.tsx`](frontend/src/components/CircuitCanvas.tsx)), auto-generated net-labeled schematic view ([`SchematicView.tsx`](frontend/src/components/SchematicView.tsx)), and Bill of Materials table with `.csv` export ([`BomView.tsx`](frontend/src/components/BomView.tsx)).
- **Logic Analyzer, Serial & WebSerial:** Multi-channel digital waveform viewer with `10 ms`–`2000 ms` zoom windows, frequency/duty-cycle stats ([`LogicAnalyzer.tsx`](frontend/src/components/LogicAnalyzer.tsx)), simulated UART console ([`SerialMonitor.tsx`](frontend/src/components/SerialMonitor.tsx)), and browser **WebSerial** hardware bridge ([`webSerial.ts`](frontend/src/engine/webSerial.ts)).
- **Shareable Projects & Presets:** Built-in presets (`Blink + Serial`, `Button Controlled LED`, `Servo Sweep` in [`presets.ts`](frontend/src/engine/presets.ts)), `diagram.json` import/export, and gzip + Base64URL hash sharing ([`shareLink.ts`](frontend/src/engine/shareLink.ts)).

---

## Supported Hardware & Components

Defined in [`frontend/src/types/circuit.ts`](frontend/src/types/circuit.ts) and [`frontend/src/engine/partRegistry.ts`](frontend/src/engine/partRegistry.ts):

| Category | Components |
| :--- | :--- |
| **Boards** | `arduino-uno`, `arduino-nano`, `esp32` |
| **Basic** | `led`, `rgb-led`, `pushbutton`, `slide-switch`, `potentiometer`, `resistor`, `buzzer` |
| **Sensors** | `ultrasonic` (HC-SR04), `dht22`, `pir-sensor`, `photoresistor` (LDR) |
| **Displays & Actuators** | `servo`, `lcd1602` (I2C `0x27`/`0x3F`), `ssd1306` (OLED 128x64 I2C `0x3C`/`0x3D`), `neopixel` (WS2812) |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React `19.3.1`, TypeScript, Vite `8.4.0`, Tailwind CSS `4.3.5`, Monaco Editor (`@monaco-editor/react`), Oxlint |
| **Simulation** | `avr8js` (`0.21.1`), Web Workers, Web Audio API (`syncBuzzerAudio`), WebSerial API |
| **Backend** | Python `3.11`, FastAPI `0.115.6`, Uvicorn `0.34.0`, Pydantic `2.10.4`, `arduino-cli` (`arduino:avr`), Docker |

---

## Getting Started

### Unified Launch (Docker Backend + Vite Frontend)
```bash
cd simutrace
./dev.sh
```
[`dev.sh`](dev.sh) builds and starts the FastAPI compiler container on `http://localhost:8000` (via `docker compose` or `docker run`) and launches Vite on `http://localhost:5173` (proxying `/api` requests to port `8000`).

### Frontend Commands
```bash
cd simutrace/frontend
npm install
npm run dev      # Vite dev server (http://localhost:5173)
npm run build    # Type-check (tsc -b) and production bundle
npm run lint     # Oxlint check
npm run preview  # Preview production build
```

---

## Repository Structure

```text
simutrace/
├── ARCHITECTURE.md                     # Architectural rules & module map
├── README.md                           # Project documentation
├── dev.sh                              # Unified backend (Docker) + frontend launcher
├── docker-compose.yml                  # FastAPI compiler service (:8000)
├── backend/
│   ├── Dockerfile                      # python:3.11-slim + arduino-cli + arduino:avr
│   ├── requirements.txt                # fastapi, uvicorn, pydantic
│   └── app/
│       ├── main.py                     # FastAPI app, CORS, /api/health, /api/compile, /api/autowire
│       ├── compiler.py                 # arduino-cli runner, SHA-256 LRU cache, avr-objdump line map
│       ├── autowire.py                 # Ollama / deterministic .ino circuit & wiring generator
│       └── schemas.py                  # Pydantic request/response models
└── frontend/
    ├── README.md                       # Frontend package scripts & setup
    ├── package.json                    # React 19, avr8js, Monaco, Tailwind, Vite, Oxlint
    ├── vite.config.ts                  # /api -> http://localhost:8000 dev proxy
    └── src/
        ├── App.tsx                     # Split-pane workbench & simulation orchestrator
        ├── main.tsx                    # React entrypoint
        ├── types/circuit.ts            # DiagramJson, PartType, SimCommand, SimEvent types
        ├── worker/sim.worker.ts        # avr8js Web Worker CPU loop & peripheral hooks
        ├── engine/
        │   ├── partRegistry.ts         # Part catalog, DOM adapter & state synchronization
        │   ├── netlist.ts              # Disjoint-Set (Union-Find) netlist resolver
        │   ├── peripherals.ts          # Behavioral models, ADC, Web Audio buzzer & wave stats
        │   ├── i2cDevices.ts           # I2C LCD1602 & SSD1306 OLED controllers + Intel HEX parser
        │   ├── signalTrackers.ts       # PWM, Tone, NeoPixel, HC-SR04, DHT22 & waveform ring trackers
        │   ├── erc.ts                  # Short-circuit, missing-resistor & floating-pin checks
        │   ├── autoWire.ts             # Sketch parser, mismatch detection & compile/autowire API
        │   ├── presets.ts              # Built-in Arduino starter circuits
        │   ├── shareLink.ts            # diagram.json I/O & gzip/Base64URL hash sharing
        │   └── webSerial.ts            # Browser WebSerial hardware bridge
        └── components/
            ├── CircuitCanvas.tsx       # Interactive component placement & SVG Manhattan wires
            ├── CodeEditor.tsx          # Monaco .ino editor with breakpoint gutter & active line
            ├── ComponentPalette.tsx    # Categorized parts toolbar
            ├── DebuggerBar.tsx         # Breakpoint Continue/Step & AVR register viewer
            ├── LogicAnalyzer.tsx       # Multi-pin digital waveform canvas & timing stats
            ├── PartControls.tsx        # Sensor/actuator sliders & attribute inspector
            ├── ProjectMenu.tsx         # JSON export/import & share-link menu
            ├── SchematicView.tsx       # Auto-laid-out SVG schematic with net labels
            ├── BomView.tsx             # Bill of Materials table & CSV export
            └── SerialMonitor.tsx       # Simulated UART & WebSerial console
```
