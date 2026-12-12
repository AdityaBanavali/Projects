interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

interface NavigatorWithSerial {
  serial?: {
    requestPort(): Promise<SerialPortLike>;
  };
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as NavigatorWithSerial).serial);
}

export class WebSerialBridge {
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private active = false;

  get isConnected(): boolean {
    return this.active;
  }

  async connect(
    baudRate: number,
    onData: (text: string) => void,
    onDisconnect: () => void,
    onError: (msg: string) => void,
  ): Promise<void> {
    const serial = (navigator as NavigatorWithSerial).serial;
    if (!serial) {
      onError('WebSerial is not supported in this browser (use Chrome/Edge over HTTPS or localhost).');
      return;
    }

    const port = await serial.requestPort();
    await port.open({ baudRate });
    this.port = port;
    this.active = true;

    const decoder = new TextDecoder();
    void (async () => {
      try {
        while (this.active && port.readable) {
          const reader = port.readable.getReader();
          this.reader = reader;
          try {
            while (this.active) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) onData(decoder.decode(value, { stream: true }));
            }
          } finally {
            reader.releaseLock();
            this.reader = null;
          }
          break;
        }
      } catch (err) {
        if (this.active) onError(err instanceof Error ? err.message : 'USB serial read failed.');
      } finally {
        await this.disconnect();
        onDisconnect();
      }
    })();
  }

  async write(text: string): Promise<void> {
    if (!this.port?.writable) return;
    const writer = this.port.writable.getWriter();
    try {
      await writer.write(new TextEncoder().encode(text));
    } finally {
      writer.releaseLock();
    }
  }

  async disconnect(): Promise<void> {
    this.active = false;
    if (this.reader) {
      try { await this.reader.cancel(); } catch {}
      this.reader = null;
    }
    if (this.port) {
      try { await this.port.close(); } catch {}
      this.port = null;
    }
  }
}
