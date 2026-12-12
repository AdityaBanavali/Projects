# ARCHITECTURE.md — Browser-Based Electronics & MCU Simulator

## 1. System Overview & Core Constraints
This project is a browser-based microcontroller and circuit simulator built with a **React + Vite + TypeScript** frontend and a **FastAPI + Docker (`arduino-cli`)** compilation backend.

### Non-Negotiable Architectural Rules
1. **Zero Main-Thread Emulation:** `avr8js` MUST execute inside a dedicated Web Worker (`frontend/src/worker/sim.worker.ts`). Never import or run `CPU` execution loops inside React components.
2. **60 FPS Batched UI Sync:** The Web Worker posts batched pin-state diffs and serial UART buffers to the main thread throttled to ~16ms (`requestAnimationFrame` cadence).
3. **Single Source of Truth (`diagram.json`):** The circuit canvas is a pure projection of a declarative JSON state (`parts` + `connections`). Never store wire endpoints or component coordinates inside local DOM state.
4. **Zero Third-Party Branding:** Never expose external simulator names (such as `wokwi`) in `diagram.json`, UI labels, component types, or exported files. Isolate the underlying web component library (`@wokwi/elements`) strictly inside `frontend/src/engine/partRegistry.ts`.
5. **Strict File Modularity:** Keep every source file under 200 lines. Split simulation logic, netlist resolution, canvas rendering, and editor panes into isolated modules.
6. **100% Open-Source Stack:** Use only open-source dependencies (`avr8js`, `@wokwi/elements`, Monaco Editor, FastAPI, Docker) with zero paid external APIs.

---

## 2. Repository Structure

```text
├── ARCHITECTURE.md
├── README.md
├── dev.sh                          # Unified startup script (backend + frontend)
├── docker-compose.yml              # FastAPI compiler service
├── backend/
│   ├── Dockerfile                  # python:3.11-slim + arduino-cli + avr core
│   ├── requirements.txt            # fastapi, uvicorn, pydantic
│   └── app/
│       ├── main.py                 # FastAPI entrypoint, CORS, /api/health, /api/compile, /api/autowire
│       ├── compiler.py             # Sandboxed arduino-cli subprocess, SHA-256 cache & objdump line map
│       ├── autowire.py             # Ollama / deterministic sketch-to-circuit auto-wire generator
│       └── schemas.py              # Request/Response Pydantic models
└── frontend/
    ├── README.md                   # Frontend package scripts & setup
    ├── package.json
    ├── vite.config.ts              # Vite dev server + /api proxy to :8000
    └── src/
        ├── types/
        │   └── circuit.ts          # DiagramJson, PartSchema, PartType, WireConnection, SimCommand/SimEvent
        ├── engine/
        │   ├── partRegistry.ts     # Maps clean PartType aliases to underlying DOM tags
        │   ├── netlist.ts          # Union-Find (Disjoint Set) electrical net resolver
        │   ├── peripherals.ts      # Behavioral models, ADC, Web Audio buzzer & waveform stats
        │   ├── i2cDevices.ts       # I2C LCD1602 & SSD1306 OLED controllers + Intel HEX parser
        │   ├── signalTrackers.ts   # PWM, Tone, NeoPixel, HC-SR04, DHT22 & waveform ring trackers
        │   ├── erc.ts              # Short-circuit, missing-resistor & floating-input ERC checks
        │   ├── autoWire.ts         # Sketch parser, mismatch detector & compile/autowire API client
        │   ├── presets.ts          # Built-in Arduino starter circuits
        │   ├── shareLink.ts        # diagram.json import/export & gzip/Base64URL hash sharing
        │   └── webSerial.ts        # Browser WebSerial hardware bridge
        ├── worker/
        │   └── sim.worker.ts       # avr8js CPU loop, Timer0/1/2, USART0, TWI, ADC, Port B/C/D hooks
        ├── components/
        │   ├── CodeEditor.tsx      # Monaco Editor wrapper (.ino C++ syntax + breakpoints)
        │   ├── CircuitCanvas.tsx   # Renders registered hardware elements + SVG Manhattan wires
        │   ├── ComponentPalette.tsx# Add/delete parts toolbar
        │   ├── PartControls.tsx    # Selected part attributes & sensor/actuator controls
        │   ├── DebuggerBar.tsx     # Breakpoint Continue/Step & AVR register display
        │   ├── LogicAnalyzer.tsx   # Multi-channel digital waveform canvas & stats
        │   ├── SchematicView.tsx   # Net-labeled SVG schematic view
        │   ├── BomView.tsx         # Bill of Materials table & CSV export
        │   ├── ProjectMenu.tsx     # JSON export/import & share-link menu
        │   └── SerialMonitor.tsx   # UART output stream + WebSerial bridge controls
        ├── main.tsx                # React entrypoint
        └── App.tsx                 # Split-pane layout + Run/Stop/Compile orchestration
```