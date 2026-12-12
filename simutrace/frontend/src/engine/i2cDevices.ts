import type { LcdState } from '../types/circuit';

interface TwiLike {
  completeStart(): void;
  completeStop(): void;
  completeConnect(ack: boolean): void;
  completeWrite(ack: boolean): void;
  completeRead(value: number): void;
}

export class I2cDisplayController {
  private twi: TwiLike;
  private activeAddr = -1;
  private lcdMem = new Uint8Array(32).fill(0x20);
  private lcdCursor = 0;
  private lcdBacklight = true;
  private lcdHighNibble = -1;
  private lcdDirty = false;
  private oledMem = new Uint8Array(1024);
  private oledMode: 'none' | 'cmd' | 'data' = 'none';
  private oledCol = 0;
  private oledPage = 0;
  private oledColStart = 0;
  private oledColEnd = 127;
  private oledPageStart = 0;
  private oledPageEnd = 7;
  private oledCmdQueue: number[] = [];
  private oledDirty = false;

  constructor(twi: TwiLike) {
    this.twi = twi;
  }

  start(): void { this.oledMode = 'none'; this.twi.completeStart(); }
  stop(): void { this.activeAddr = -1; this.oledMode = 'none'; this.twi.completeStop(); }

  connectToSlave(addr: number, write: boolean): void {
    this.activeAddr = addr;
    const known = addr === 0x27 || addr === 0x3f || addr === 0x3c || addr === 0x3d;
    this.twi.completeConnect(write && known);
  }

  readByte(): void { this.twi.completeRead(0xff); }

  writeByte(value: number): void {
    if (this.activeAddr === 0x27 || this.activeAddr === 0x3f) this.handleLcdByte(value);
    else if (this.activeAddr === 0x3c || this.activeAddr === 0x3d) this.handleOledByte(value);
    this.twi.completeWrite(true);
  }

  private handleLcdByte(byte: number): void {
    this.lcdBacklight = (byte & 0x08) !== 0;
    const en = (byte & 0x04) !== 0;
    const rs = (byte & 0x01) !== 0;
    const nibble = (byte >> 4) & 0x0f;
    if (!en) {
      if (this.lcdHighNibble === -1) this.lcdHighNibble = nibble;
      else {
        const full = (this.lcdHighNibble << 4) | nibble;
        this.lcdHighNibble = -1;
        this.execLcd(full, rs);
      }
      this.lcdDirty = true;
    }
  }

  private execLcd(val: number, rs: boolean): void {
    if (rs) {
      this.lcdMem[this.lcdCursor % 32] = val;
      this.lcdCursor = (this.lcdCursor + 1) % 32;
    } else if (val === 0x01) {
      this.lcdMem.fill(0x20);
      this.lcdCursor = 0;
    } else if (val === 0x02) {
      this.lcdCursor = 0;
    } else if ((val & 0x80) !== 0) {
      const addr = val & 0x7f;
      this.lcdCursor = addr >= 0x40 ? 16 + ((addr - 0x40) % 16) : addr % 16;
    }
  }

  private handleOledByte(byte: number): void {
    if (this.oledMode === 'none') {
      this.oledMode = byte === 0x40 ? 'data' : 'cmd';
      return;
    }
    if (this.oledMode === 'cmd') {
      this.oledCmdQueue.push(byte);
      const [c0, c1, c2] = this.oledCmdQueue;
      if (c0 === 0x21 && this.oledCmdQueue.length === 3) {
        this.oledColStart = c1 & 0x7f; this.oledColEnd = c2 & 0x7f; this.oledCol = this.oledColStart; this.oledCmdQueue = [];
      } else if (c0 === 0x22 && this.oledCmdQueue.length === 3) {
        this.oledPageStart = c1 & 0x07; this.oledPageEnd = c2 & 0x07; this.oledPage = this.oledPageStart; this.oledCmdQueue = [];
      } else if (c0 !== 0x21 && c0 !== 0x22) {
        if (c0 >= 0xb0 && c0 <= 0xb7) this.oledPage = c0 & 0x07;
        else if (c0 <= 0x0f) this.oledCol = (this.oledCol & 0xf0) | (c0 & 0x0f);
        else if (c0 >= 0x10 && c0 <= 0x1f) this.oledCol = (this.oledCol & 0x0f) | ((c0 & 0x0f) << 4);
        this.oledCmdQueue = [];
      }
      return;
    }
    const idx = (this.oledPage & 0x07) * 128 + (this.oledCol & 0x7f);
    this.oledMem[idx] = byte;
    this.oledDirty = true;
    this.oledCol++;
    if (this.oledCol > this.oledColEnd) {
      this.oledCol = this.oledColStart;
      this.oledPage = this.oledPage >= this.oledPageEnd ? this.oledPageStart : this.oledPage + 1;
    }
  }

  consumeLcd(): LcdState | null {
    if (!this.lcdDirty) return null;
    this.lcdDirty = false;
    return { characters: Array.from(this.lcdMem), backlight: this.lcdBacklight };
  }

  consumeOled(): number[] | null {
    if (!this.oledDirty) return null;
    this.oledDirty = false;
    return Array.from(this.oledMem);
  }
}

export function parseIntelHex(hex: string, flashWords = 0x4000): Uint16Array {
  const progMem = new Uint16Array(flashWords);
  const progBytes = new Uint8Array(progMem.buffer);
  let baseAddress = 0;
  for (const rawLine of hex.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith(':') || line.length < 11) continue;
    const len = parseInt(line.slice(1, 3), 16);
    const addr = parseInt(line.slice(3, 7), 16);
    const type = parseInt(line.slice(7, 9), 16);
    if (type === 0x01) break;
    if (type === 0x02 && len >= 2) { baseAddress = parseInt(line.slice(9, 13), 16) << 4; continue; }
    if (type === 0x04 && len >= 2) { baseAddress = parseInt(line.slice(9, 13), 16) << 16; continue; }
    if (type !== 0x00) continue;
    for (let i = 0; i < len; i++) {
      const target = baseAddress + addr + i;
      if (target < progBytes.length) progBytes[target] = parseInt(line.slice(9 + i * 2, 11 + i * 2), 16);
    }
  }
  return progMem;
}
