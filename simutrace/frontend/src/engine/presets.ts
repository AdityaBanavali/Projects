import type { DiagramJson } from '../types/circuit';

export interface CircuitPreset {
  id: string;
  label: string;
  code: string;
  diagram: DiagramJson;
}

export const CIRCUIT_PRESETS: readonly CircuitPreset[] = [
  {
    id: 'blink-serial',
    label: 'Blink + Serial',
    code: `void setup() {
  Serial.begin(9600);
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  Serial.println("LED ON");
  delay(500);
  digitalWrite(13, LOW);
  Serial.println("LED OFF");
  delay(500);
}
`,
    diagram: {
      version: 1,
      author: 'SimuTrace',
      editor: 'simutrace',
      parts: [
        { id: 'uno', type: 'arduino-uno', top: 130, left: 40 },
        { id: 'r1', type: 'resistor', top: 75, left: 370, attrs: { value: '220' } },
        { id: 'led1', type: 'led', top: 38, left: 465, attrs: { color: 'red', label: 'D13' } },
      ],
      connections: [
        ['uno:13', 'r1:1', '#22c55e', []],
        ['r1:2', 'led1:A', '#22c55e', []],
        ['led1:C', 'uno:GND.1', '#1e293b', []],
      ],
    },
  },
  {
    id: 'button-led',
    label: 'Button Controlled LED',
    code: `const int btnPin = 2;
const int ledPin = 13;

void setup() {
  pinMode(btnPin, INPUT);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  digitalWrite(ledPin, digitalRead(btnPin));
  delay(25);
}
`,
    diagram: {
      version: 1,
      author: 'SimuTrace',
      editor: 'simutrace',
      parts: [
        { id: 'uno', type: 'arduino-uno', top: 130, left: 40 },
        { id: 'led1', type: 'led', top: 45, left: 390, attrs: { color: 'green', label: 'D13' } },
        { id: 'btn1', type: 'pushbutton', top: 155, left: 390, attrs: { color: 'blue', label: 'BTN' } },
        { id: 'r1', type: 'resistor', top: 255, left: 390, attrs: { value: '10000' } },
      ],
      connections: [
        ['uno:13', 'led1:A', '#22c55e', []],
        ['uno:GND.1', 'led1:C', '#1e293b', []],
        ['uno:5V', 'btn1:1.l', '#ef4444', []],
        ['btn1:2.l', 'uno:2', '#3b82f6', []],
        ['uno:2', 'r1:1', '#3b82f6', []],
        ['r1:2', 'uno:GND.2', '#1e293b', []],
      ],
    },
  },
  {
    id: 'servo-sweep',
    label: 'Servo Sweep',
    code: `#include <Servo.h>

Servo servo1;

void setup() {
  servo1.attach(9, 1000, 2000);
}

void loop() {
  for (int pos = 0; pos <= 180; pos += 10) {
    servo1.write(pos);
    delay(80);
  }
  for (int pos = 180; pos >= 0; pos -= 10) {
    servo1.write(pos);
    delay(80);
  }
}
`,
    diagram: {
      version: 1,
      author: 'SimuTrace',
      editor: 'simutrace',
      parts: [
        { id: 'uno', type: 'arduino-uno', top: 130, left: 40 },
        { id: 'servo1', type: 'servo', top: 90, left: 390, attrs: { horn: 'single' } },
      ],
      connections: [
        ['uno:5V', 'servo1:V+', '#ef4444', []],
        ['uno:GND.2', 'servo1:GND', '#1e293b', []],
        ['uno:9', 'servo1:PWM', '#eab308', []],
      ],
    },
  },
];
