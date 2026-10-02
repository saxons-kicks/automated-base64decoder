// Gera os ícones PNG (16/48/128) do "Automated Base64 Decoder".
//
// Usa apenas módulos nativos do Node (zlib) — sem dependências externas.
// Desenha um quadrado com fundo escuro (#1e1e2e) e um "B" claro desenhado
// a partir de um bitmap simples, salvando PNGs válidos em icons/.
//
// Uso: node tools/generate-icons.js

'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ICONS_DIR = path.join(__dirname, '..', 'icons');

// Cores (RGB).
const BG = [30, 30, 46]; // #1e1e2e
const FG = [230, 230, 239]; // #e6e6ef

// Bitmap 5x7 da letra "B" (1 = pixel aceso).
const GLYPH_B = [
  [1, 1, 1, 1, 0],
  [1, 0, 0, 0, 1],
  [1, 0, 0, 0, 1],
  [1, 1, 1, 1, 0],
  [1, 0, 0, 0, 1],
  [1, 0, 0, 0, 1],
  [1, 1, 1, 1, 0],
];
const GLYPH_W = 5;
const GLYPH_H = 7;

/** CRC32 para os chunks do PNG. */
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let k = 0; k < 8; k++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/** Gera um PNG RGB (sem alfa) de tamanho `size` com fundo + glifo "B". */
function makePng(size) {
  // Buffer de pixels RGB.
  const row = size * 3;
  const pixels = Buffer.alloc(size * row);

  // Preenche o fundo.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const off = y * row + x * 3;
      pixels[off] = BG[0];
      pixels[off + 1] = BG[1];
      pixels[off + 2] = BG[2];
    }
  }

  // Desenha o glifo "B" centralizado, escalado para caber com margem.
  const margin = Math.max(1, Math.round(size * 0.2));
  const avail = size - margin * 2;
  const scale = Math.max(1, Math.floor(Math.min(avail / GLYPH_W, avail / GLYPH_H)));
  const glyphPxW = GLYPH_W * scale;
  const glyphPxH = GLYPH_H * scale;
  const startX = Math.floor((size - glyphPxW) / 2);
  const startY = Math.floor((size - glyphPxH) / 2);

  for (let gy = 0; gy < GLYPH_H; gy++) {
    for (let gx = 0; gx < GLYPH_W; gx++) {
      if (!GLYPH_B[gy][gx]) continue;
      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          const px = startX + gx * scale + sx;
          const py = startY + gy * scale + sy;
          if (px < 0 || py < 0 || px >= size || py >= size) continue;
          const off = py * row + px * 3;
          pixels[off] = FG[0];
          pixels[off + 1] = FG[1];
          pixels[off + 2] = FG[2];
        }
      }
    }
  }

  // Monta os dados raw com filtro 0 (None) por linha.
  const raw = Buffer.alloc(size * (row + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (row + 1)] = 0; // filtro None
    pixels.copy(raw, y * (row + 1) + 1, y * row, y * row + row);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); // largura
  ihdr.writeUInt32BE(size, 4); // altura
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: 2 = truecolor RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function main() {
  if (!fs.existsSync(ICONS_DIR)) {
    fs.mkdirSync(ICONS_DIR, { recursive: true });
  }
  [16, 48, 128].forEach((size) => {
    const png = makePng(size);
    const dest = path.join(ICONS_DIR, `icon${size}.png`);
    fs.writeFileSync(dest, png);
    console.log(`${dest} ${png.length} bytes`);
  });
}

main();
