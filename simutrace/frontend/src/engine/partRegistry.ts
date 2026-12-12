import '@wokwi/elements';
import type {
  ArduinoNanoElement, ArduinoUnoElement, BuzzerElement, ESP32DevkitV1Element,
  LCD1602Element, LEDElement, NeoPixelElement, PhotoresistorSensorElement,
  PotentiometerElement, PushbuttonElement, ResistorElement, RGBLedElement,
  ServoElement, SlideSwitchElement, SSD1306Element,
} from '@wokwi/elements';
import type { CircuitPart, PartAttrs, PartCategory, PartPinInfo, PartType, PinStateMap } from '../types/circuit';
import type { LcdState } from '../types/circuit';

const PART_TAG_MAP: Record<PartType, string> = {
  'arduino-uno': 'wokwi-arduino-uno',
  'arduino-nano': 'wokwi-arduino-nano',
  esp32: 'wokwi-esp32-devkit-v1',
  led: 'wokwi-led',
  'rgb-led': 'wokwi-rgb-led',
  pushbutton: 'wokwi-pushbutton',
  'slide-switch': 'wokwi-slide-switch',
  potentiometer: 'wokwi-potentiometer',
  resistor: 'wokwi-resistor',
  buzzer: 'wokwi-buzzer',
  ultrasonic: 'wokwi-hc-sr04',
  dht22: 'wokwi-dht22',
  'pir-sensor': 'wokwi-pir-motion-sensor',
  photoresistor: 'wokwi-photoresistor-sensor',
  servo: 'wokwi-servo',
  lcd1602: 'wokwi-lcd1602',
  ssd1306: 'wokwi-ssd1306',
  neopixel: 'wokwi-neopixel',
};

export const PART_CATALOG: ReadonlyArray<{ type: PartType; label: string; category: PartCategory }> = [
  { type: 'arduino-uno', label: 'Arduino Uno', category: 'Boards' },
  { type: 'arduino-nano', label: 'Arduino Nano', category: 'Boards' },
  { type: 'esp32', label: 'ESP32 DevKit', category: 'Boards' },
  { type: 'led', label: 'LED', category: 'Basic' },
  { type: 'rgb-led', label: 'RGB LED', category: 'Basic' },
  { type: 'pushbutton', label: 'Pushbutton', category: 'Basic' },
  { type: 'slide-switch', label: 'Slide Switch', category: 'Basic' },
  { type: 'potentiometer', label: 'Potentiometer', category: 'Basic' },
  { type: 'resistor', label: 'Resistor', category: 'Basic' },
  { type: 'buzzer', label: 'Buzzer', category: 'Basic' },
  { type: 'ultrasonic', label: 'Ultrasonic (HC-SR04)', category: 'Sensors' },
  { type: 'dht22', label: 'DHT22 Temp/Hum', category: 'Sensors' },
  { type: 'pir-sensor', label: 'PIR Motion', category: 'Sensors' },
  { type: 'photoresistor', label: 'Photoresistor (LDR)', category: 'Sensors' },
  { type: 'servo', label: 'Servo Motor', category: 'Displays & Actuators' },
  { type: 'lcd1602', label: 'LCD 1602 (I2C)', category: 'Displays & Actuators' },
  { type: 'ssd1306', label: 'OLED 128x64 (I2C)', category: 'Displays & Actuators' },
  { type: 'neopixel', label: 'NeoPixel (WS2812)', category: 'Displays & Actuators' },
];

const DEFAULT_ATTRS: Partial<Record<PartType, (id: string) => PartAttrs>> = {
  led: (id) => ({ color: 'red', label: id }),
  pushbutton: (id) => ({ color: 'blue', label: id }),
  'slide-switch': () => ({ value: 0 }),
  potentiometer: () => ({ value: 512 }),
  resistor: () => ({ value: '220' }),
  ultrasonic: () => ({ distance: 100 }),
  dht22: () => ({ temp: 24, humidity: 50 }),
  'pir-sensor': () => ({ motion: false }),
  photoresistor: () => ({ lux: 512 }),
  servo: () => ({ horn: 'single' }),
  lcd1602: () => ({ pins: 'i2c' }),
};

export interface VisualSyncState {
  pinStates: PinStateMap;
  isRunning: boolean;
  servoAngles: Record<string, number>;
  buzzerActive: Record<string, boolean>;
  lcdState: LcdState | null;
  oledBuffer: number[] | null;
  neopixelRgb: [number, number, number] | null;
}

export function isValidPartType(value: unknown): value is PartType {
  return typeof value === 'string' && value in PART_TAG_MAP;
}

export function createPart(existingIds: ReadonlySet<string>, type: PartType, index: number): CircuitPart {
  const base = type.replace(/[^a-z0-9]/gi, '').slice(0, 6);
  let suffix = 1;
  while (existingIds.has(`${base}${suffix}`)) suffix++;
  const id = `${base}${suffix}`;
  const offset = (index % 6) * 28;
  return { id, type, left: 370 + offset, top: 60 + offset, attrs: DEFAULT_ATTRS[type]?.(id) };
}

export function getPartTag(type: PartType): string { return PART_TAG_MAP[type]; }

export function getPartPinInfo(element: HTMLElement): PartPinInfo[] {
  const withPins = element as HTMLElement & { pinInfo?: ReadonlyArray<{ name: string; x: number; y: number }> };
  return Array.isArray(withPins.pinInfo) ? withPins.pinInfo.map((p) => ({ name: p.name, x: p.x, y: p.y })) : [];
}

export function applyPartState(element: HTMLElement, part: CircuitPart, state: VisualSyncState): void {
  const { pinStates, isRunning, servoAngles, buzzerActive, lcdState, oledBuffer, neopixelRgb } = state;
  if (part.type === 'arduino-uno' || part.type === 'arduino-nano') {
    const board = element as unknown as ArduinoUnoElement | ArduinoNanoElement;
    board.ledPower = isRunning;
    board.led13 = Boolean(pinStates[`${part.id}:13`]);
  } else if (part.type === 'esp32') {
    const esp = element as unknown as ESP32DevkitV1Element;
    esp.ledPower = isRunning;
    esp.led1 = Boolean(pinStates[`${part.id}:D2`]);
  } else if (part.type === 'led') {
    const led = element as unknown as LEDElement;
    led.color = String(part.attrs?.color ?? 'red');
    led.label = String(part.attrs?.label ?? '');
    led.value = pinStates[`${part.id}:A`] === true && pinStates[`${part.id}:C`] === false;
  } else if (part.type === 'rgb-led') {
    const rgb = element as unknown as RGBLedElement;
    const com = pinStates[`${part.id}:COM`];
    const on = (pin: string) => (com === false ? pinStates[pin] === true : com === true ? pinStates[pin] === false : false) ? 1 : 0;
    rgb.ledRed = on(`${part.id}:R`);
    rgb.ledGreen = on(`${part.id}:G`);
    rgb.ledBlue = on(`${part.id}:B`);
  } else if (part.type === 'pushbutton') {
    const btn = element as unknown as PushbuttonElement;
    btn.color = String(part.attrs?.color ?? 'red');
    btn.label = String(part.attrs?.label ?? '');
  } else if (part.type === 'slide-switch') {
    (element as unknown as SlideSwitchElement).value = Number(part.attrs?.value ?? 0);
  } else if (part.type === 'potentiometer') {
    const pot = element as unknown as PotentiometerElement;
    pot.min = 0;
    pot.max = 1023;
    pot.value = Number(part.attrs?.value ?? 512);
  } else if (part.type === 'resistor') {
    (element as unknown as ResistorElement).value = String(part.attrs?.value ?? '220');
  } else if (part.type === 'buzzer') {
    (element as unknown as BuzzerElement).hasSignal = Boolean(buzzerActive[part.id]);
  } else if (part.type === 'photoresistor') {
    const ldr = element as unknown as PhotoresistorSensorElement;
    ldr.ledPower = isRunning;
    ldr.ledDO = Number(part.attrs?.lux ?? 512) < 512;
  } else if (part.type === 'servo') {
    const servo = element as unknown as ServoElement;
    servo.horn = (part.attrs?.horn as ServoElement['horn']) ?? 'single';
    servo.angle = servoAngles[part.id] ?? 0;
  } else if (part.type === 'lcd1602') {
    const lcd = element as unknown as LCD1602Element;
    lcd.pins = 'i2c';
    if (lcdState) { lcd.backlight = lcdState.backlight; lcd.characters = new Uint8Array(lcdState.characters); }
  } else if (part.type === 'ssd1306') {
    const oled = element as unknown as SSD1306Element;
    if (oledBuffer && oled.imageData) {
      const px = oled.imageData.data;
      for (let page = 0; page < 8; page++) {
        for (let col = 0; col < 128; col++) {
          const byte = oledBuffer[page * 128 + col] ?? 0;
          for (let bit = 0; bit < 8; bit++) {
            const idx = ((page * 8 + bit) * 128 + col) * 4;
            const lit = (byte & (1 << bit)) !== 0;
            px[idx] = lit ? 160 : 0; px[idx + 1] = lit ? 235 : 0; px[idx + 2] = lit ? 255 : 0; px[idx + 3] = 255;
          }
        }
      }
      oled.redraw();
    }
  } else if (part.type === 'neopixel') {
    const np = element as unknown as NeoPixelElement;
    [np.r, np.g, np.b] = neopixelRgb ?? [0, 0, 0];
  }
}

export function attachPartListeners(
  element: HTMLElement,
  part: CircuitPart,
  onPressChange: (partId: string, pressed: boolean) => void,
  onAttrChange: (partId: string, key: string, value: string | number | boolean) => void,
): () => void {
  if (part.type === 'pushbutton') {
    const onPress = () => onPressChange(part.id, true);
    const onRelease = () => onPressChange(part.id, false);
    element.addEventListener('button-press', onPress);
    element.addEventListener('button-release', onRelease);
    return () => { element.removeEventListener('button-press', onPress); element.removeEventListener('button-release', onRelease); };
  }
  if (part.type === 'slide-switch' || part.type === 'potentiometer') {
    const onInput = () => {
      const val = Number((element as unknown as { value?: number }).value ?? 0);
      onAttrChange(part.id, 'value', val);
    };
    element.addEventListener('input', onInput);
    return () => element.removeEventListener('input', onInput);
  }
  return () => {};
}
