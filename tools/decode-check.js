// Verificação standalone do algoritmo de decodificação usado em content.js.
// Replica a mesma lógica (atob -> Uint8Array -> TextDecoder utf-8 fatal).
'use strict';

const BASE64_RE = /^[A-Za-z0-9+/\-_]+={0,2}$/;

function atob(str) {
  return Buffer.from(str, 'base64').toString('binary');
}

function decodeBase64(raw) {
  try {
    if (typeof raw !== 'string') return { ok: false };
    let s = raw.trim();
    if (s.length < 4) return { ok: false };
    if (!BASE64_RE.test(s)) return { ok: false };
    let normalized = s.replace(/-/g, '+').replace(/_/g, '/');
    const mod = normalized.length % 4;
    if (mod === 1) return { ok: false };
    if (mod === 2) normalized += '==';
    else if (mod === 3) normalized += '=';
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (decoded.length === 0) return { ok: false };
    let controlCount = 0;
    for (let j = 0; j < decoded.length; j++) {
      const code = decoded.charCodeAt(j);
      const isAllowedControl = code === 9 || code === 10 || code === 13;
      if ((code < 32 && !isAllowedControl) || code === 127) controlCount++;
    }
    if (controlCount / decoded.length >= 0.15) return { ok: false };
    return { ok: true, text: decoded };
  } catch (_e) {
    return { ok: false };
  }
}

const cases = [
  'aHR0cHM6Ly9leGFtcGxlLmNvbQ==', // https://example.com
  'b2zDoQ==', // olá (multibyte)
  'U8OjbyBQYXVsbyAtIGHDp8OjbyE=', // acentos
  'hello world', // não base64 (tem espaço)
  'bm90X2EgdXJs', // texto comum válido em base64
];

for (const c of cases) {
  const r = decodeBase64(c);
  console.log(JSON.stringify(c) + ' => ' + JSON.stringify(r));
}
