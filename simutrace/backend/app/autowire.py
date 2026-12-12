import json
import re
import urllib.request
from typing import Any

ALLOWED_TYPES = {
    "arduino-uno", "arduino-nano", "esp32", "led", "rgb-led", "pushbutton",
    "slide-switch", "potentiometer", "resistor", "buzzer", "ultrasonic",
    "dht22", "pir-sensor", "photoresistor", "servo", "lcd1602", "ssd1306", "neopixel",
}

COMMENT_RE = re.compile(r"//.*?$|/\*.*?\*/", re.MULTILINE | re.DOTALL)
CONST_RE = re.compile(r"(?:#define\s+|(?:const\s+)?(?:int|uint8_t|byte)\s+)(\w+)\s*=?\s*(A?\d+)\s*;?")
SERVO_DECL_RE = re.compile(r"\bServo\s+(\w+)\s*;")
SERVO_ATTACH_RE = re.compile(r"\b(\w+)\.attach\(\s*(A?\w+)")
PINMODE_RE = re.compile(r"\bpinMode\(\s*(A?\w+)\s*,\s*(OUTPUT|INPUT_PULLUP|INPUT)\s*\)")
ANALOG_RE = re.compile(r"\banalogRead\(\s*(A?\w+)\s*\)")
TONE_RE = re.compile(r"\btone\(\s*(A?\w+)\s*,")


def _resolve_pin(token: str, symbols: dict[str, str], analog_hint: bool = False) -> str | None:
    raw = symbols.get(token, token).strip()
    if re.fullmatch(r"A[0-5]", raw):
        return raw
    if re.fullmatch(r"\d+", raw):
        n = int(raw)
        if analog_hint and 0 <= n <= 5:
            return f"A{n}"
        if 0 <= n <= 13:
            return str(n)
    return None


def _try_ollama(code: str) -> dict[str, Any] | None:
    prompt = (
        "Return ONLY valid JSON for DiagramJson {version:1,parts:[{id,type,top,left,attrs}],connections:[[from,to,color,[]]]} "
        f"using types {sorted(ALLOWED_TYPES)} for Arduino sketch:\n{code}"
    )
    body = json.dumps({"model": "llama3.2", "prompt": prompt, "stream": False, "format": "json"}).encode("utf-8")
    req = urllib.request.Request("http://localhost:11434/api/generate", data=body, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        parsed = json.loads(payload.get("response", "{}"))
        if isinstance(parsed.get("parts"), list) and isinstance(parsed.get("connections"), list):
            if all(isinstance(p, dict) and p.get("type") in ALLOWED_TYPES for p in parsed["parts"]):
                return parsed
    except Exception:
        return None
    return None


def _deterministic_autowire(code: str) -> tuple[dict[str, Any], list[str]]:
    clean = COMMENT_RE.sub("", code)
    symbols = {m.group(1): m.group(2) for m in CONST_RE.finditer(clean)}
    parts: list[dict[str, Any]] = [{"id": "uno", "type": "arduino-uno", "top": 130, "left": 40}]
    connections: list[list[Any]] = []
    notes: list[str] = []
    used_pins: set[str] = set()
    slot = 0

    def next_pos() -> tuple[int, int]:
        nonlocal slot
        col, row = divmod(slot, 3)
        slot += 1
        return 380 + col * 200, 45 + row * 120

    servo_vars = set(SERVO_DECL_RE.findall(clean))
    for var, tok in SERVO_ATTACH_RE.findall(clean):
        if var in servo_vars:
            pin = _resolve_pin(tok, symbols)
            if pin and pin not in used_pins:
                used_pins.add(pin)
                left, top = next_pos()
                sid = f"servo{len(parts)}"
                parts.append({"id": sid, "type": "servo", "top": top, "left": left, "attrs": {"horn": "single"}})
                connections.extend([["uno:5V", f"{sid}:V+", "#ef4444", []], ["uno:GND.2", f"{sid}:GND", "#1e293b", []], [f"uno:{pin}", f"{sid}:PWM", "#eab308", []]])

    for tok in TONE_RE.findall(clean):
        pin = _resolve_pin(tok, symbols)
        if pin and pin not in used_pins:
            used_pins.add(pin)
            left, top = next_pos()
            bid = f"buz{len(parts)}"
            parts.append({"id": bid, "type": "buzzer", "top": top, "left": left})
            connections.extend([[f"uno:{pin}", f"{bid}:1", "#eab308", []], [f"{bid}:2", "uno:GND.1", "#1e293b", []]])

    for tok, mode in PINMODE_RE.findall(clean):
        pin = _resolve_pin(tok, symbols)
        if not pin or pin in used_pins:
            continue
        used_pins.add(pin)
        left, top = next_pos()
        if mode == "OUTPUT":
            rid, lid = f"r{len(parts)}", f"led{len(parts)}"
            parts.append({"id": rid, "type": "resistor", "top": top + 30, "left": left, "attrs": {"value": "220"}})
            parts.append({"id": lid, "type": "led", "top": top, "left": left + 90, "attrs": {"color": "red", "label": f"D{pin}"}})
            connections.extend([[f"uno:{pin}", f"{rid}:1", "#22c55e", []], [f"{rid}:2", f"{lid}:A", "#22c55e", []], [f"{lid}:C", "uno:GND.1", "#1e293b", []]])
        elif mode == "INPUT_PULLUP":
            btn_id = f"btn{len(parts)}"
            parts.append({"id": btn_id, "type": "pushbutton", "top": top, "left": left, "attrs": {"color": "blue", "label": f"D{pin}"}})
            connections.extend([[f"uno:{pin}", f"{btn_id}:1.l", "#3b82f6", []], [f"{btn_id}:2.l", "uno:GND.2", "#1e293b", []]])
        else:
            btn_id, rid = f"btn{len(parts)}", f"r{len(parts)}"
            parts.append({"id": btn_id, "type": "pushbutton", "top": top, "left": left, "attrs": {"color": "blue", "label": f"D{pin}"}})
            parts.append({"id": rid, "type": "resistor", "top": top + 55, "left": left, "attrs": {"value": "10000"}})
            connections.extend([["uno:5V", f"{btn_id}:1.l", "#ef4444", []], [f"{btn_id}:2.l", f"uno:{pin}", "#3b82f6", []], [f"uno:{pin}", f"{rid}:1", "#3b82f6", []], [f"{rid}:2", "uno:GND.2", "#1e293b", []]])

    for tok in ANALOG_RE.findall(clean):
        pin = _resolve_pin(tok, symbols, analog_hint=True)
        if pin and pin not in used_pins:
            used_pins.add(pin)
            left, top = next_pos()
            pid = f"pot{len(parts)}"
            parts.append({"id": pid, "type": "potentiometer", "top": top, "left": left, "attrs": {"value": 512}})
            connections.extend([["uno:5V", f"{pid}:VCC", "#ef4444", []], [f"{pid}:SIG", f"uno:{pin}", "#22c55e", []], ["uno:GND.3", f"{pid}:GND", "#1e293b", []]])

    if "Serial.begin" in clean:
        notes.append("Serial UART enabled (pins 0/1 reserved for USB).")

    return {"version": 1, "author": "SimuTrace", "editor": "simutrace", "parts": parts, "connections": connections}, notes


def generate_autowire(code: str, use_ollama: bool = True) -> tuple[dict[str, Any], str, list[str]]:
    if use_ollama:
        ollama_diagram = _try_ollama(code)
        if ollama_diagram is not None:
            return ollama_diagram, "ollama", []
    diagram, notes = _deterministic_autowire(code)
    return diagram, "parser", notes
