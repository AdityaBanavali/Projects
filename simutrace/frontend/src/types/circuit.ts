export type PartType =
  | 'arduino-uno'
  | 'arduino-nano'
  | 'esp32'
  | 'led'
  | 'rgb-led'
  | 'pushbutton'
  | 'slide-switch'
  | 'potentiometer'
  | 'resistor'
  | 'buzzer'
  | 'ultrasonic'
  | 'dht22'
  | 'pir-sensor'
  | 'photoresistor'
  | 'servo'
  | 'lcd1602'
  | 'ssd1306'
  | 'neopixel';

export type PartCategory = 'Boards' | 'Basic' | 'Sensors' | 'Displays & Actuators';

export type PartAttrs = Record<string, string | number | boolean>;

export interface CircuitPart {
  id: string;
  type: PartType;
  top: number;
  left: number;
  rotate?: number;
  attrs?: PartAttrs;
}

export type WireConnection = [
  from: string,
  to: string,
  color: string,
  instructions?: string[],
];

export interface DiagramJson {
  version: number;
  author?: string;
  editor?: string;
  parts: CircuitPart[];
  connections: WireConnection[];
}

export interface PartPinInfo {
  name: string;
  x: number;
  y: number;
}

export interface UltrasonicBinding {
  id: string;
  trigPin: string;
  echoPin: string;
  distanceCm: number;
}

export interface DhtBinding {
  id: string;
  pin: string;
  tempC: number;
  humidity: number;
}

export interface LcdState {
  characters: number[];
  backlight: boolean;
}

export interface WaveformSample {
  pin: string;
  high: boolean;
  cycle: number;
}

export interface AvrRegisters {
  PORTB: number;
  PORTC: number;
  PORTD: number;
  DDRB: number;
  PC: number;
  SP: number;
}

export type McuPinMode = 'high' | 'low' | 'pullup' | 'input';
export type McuPinMap = Record<string, McuPinMode>;
export type PinStateMap = Record<string, boolean>;
export type PwmPulseMap = Record<string, number>;
export type ToneFreqMap = Record<string, number>;
export type AnalogVoltageMap = Record<string, number>;

export type SimCommand =
  | { type: 'start'; hex: string; clockHz?: number; breakpointPcs?: number[] }
  | { type: 'stop' }
  | { type: 'reset' }
  | { type: 'SET_BREAKPOINTS'; pcs: number[] }
  | { type: 'CONTINUE' }
  | { type: 'STEP' }
  | { type: 'INPUT_PIN'; pin: string; value: boolean }
  | { type: 'ANALOG_PIN'; pin: string; voltage: number }
  | { type: 'ULTRASONIC_CONFIG'; sensors: UltrasonicBinding[] }
  | { type: 'DHT_CONFIG'; sensors: DhtBinding[] };

export type SimEvent =
  | {
      type: 'state';
      running: boolean;
      pins: McuPinMap;
      pwm?: PwmPulseMap;
      tones?: ToneFreqMap;
      neopixels?: Record<string, [number, number, number]>;
      cycles?: number;
    }
  | { type: 'WAVEFORM_DATA'; samples: WaveformSample[]; cycle: number }
  | { type: 'DEBUG_PAUSED'; pc: number; regs: AvrRegisters }
  | { type: 'SERIAL_OUT'; data: string }
  | { type: 'LCD_UPDATE'; state: LcdState }
  | { type: 'OLED_UPDATE'; buffer: number[] }
  | { type: 'error'; message: string };
