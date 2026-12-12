import type { DiagramJson, WireConnection } from '../types/circuit';
import { isValidPartType } from './partRegistry';

export function parseDiagramJson(raw: string): DiagramJson {
  const parsed = JSON.parse(raw) as Partial<DiagramJson>;
  if (!parsed || !Array.isArray(parsed.parts) || !Array.isArray(parsed.connections)) {
    throw new Error('Invalid diagram JSON: missing parts or connections.');
  }
  const parts = parsed.parts.map((part) => {
    if (!part || typeof part.id !== 'string' || !isValidPartType(part.type) || typeof part.left !== 'number' || typeof part.top !== 'number') {
      throw new Error('Invalid part entry in diagram JSON.');
    }
    return { id: part.id, type: part.type, left: part.left, top: part.top, rotate: part.rotate, attrs: part.attrs };
  });
  const connections: WireConnection[] = parsed.connections.map((conn) => {
    if (!Array.isArray(conn) || typeof conn[0] !== 'string' || typeof conn[1] !== 'string') {
      throw new Error('Invalid wire connection in diagram JSON.');
    }
    return [conn[0], conn[1], typeof conn[2] === 'string' ? conn[2] : '#22c55e', Array.isArray(conn[3]) ? conn[3] : []];
  });
  return { version: typeof parsed.version === 'number' ? parsed.version : 1, author: 'SimuTrace', editor: 'simutrace', parts, connections };
}

export function exportDiagramJson(diagram: DiagramJson): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(diagram, null, 2)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: 'diagram.json' }).click();
  URL.revokeObjectURL(url);
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function transformBytes(bytes: Uint8Array, mode: 'compress' | 'decompress'): Promise<Uint8Array> {
  const stream = mode === 'compress' ? new CompressionStream('gzip') : new DecompressionStream('gzip');
  const writer = stream.writable.getWriter();
  await writer.write(new Uint8Array(bytes));
  await writer.close();
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

export async function encodeShareHash(code: string, diagram: DiagramJson): Promise<string> {
  const jsonBytes = new TextEncoder().encode(JSON.stringify({ code, diagram }));
  if (typeof CompressionStream !== 'undefined') {
    return `#code=gz:${toBase64Url(await transformBytes(jsonBytes, 'compress'))}`;
  }
  return `#code=raw:${toBase64Url(jsonBytes)}`;
}

export async function decodeShareHash(hash: string): Promise<{ code: string; diagram: DiagramJson } | null> {
  if (!hash.startsWith('#code=')) return null;
  const payload = hash.slice(6);
  let bytes: Uint8Array;
  if (payload.startsWith('gz:') && typeof DecompressionStream !== 'undefined') {
    bytes = await transformBytes(fromBase64Url(payload.slice(3)), 'decompress');
  } else if (payload.startsWith('raw:')) {
    bytes = fromBase64Url(payload.slice(4));
  } else {
    bytes = fromBase64Url(payload);
  }
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { code?: unknown; diagram?: unknown };
  if (typeof parsed.code !== 'string' || !parsed.diagram) return null;
  return { code: parsed.code, diagram: parseDiagramJson(JSON.stringify(parsed.diagram)) };
}
