// Pure ISO/IEC 18004 Byte-Mode QR Code Matrix Generator (Versions 1–10, ECC Level M)

interface QrVersionSpec {
  version: number;
  ecPerBlock: number;
  b1Count: number;
  b1Data: number;
  b2Count: number;
  b2Data: number;
  align: number[];
}

const VERSION_SPECS: QrVersionSpec[] = [
  { version: 1, ecPerBlock: 10, b1Count: 1, b1Data: 16, b2Count: 0, b2Data: 0, align: [] },
  { version: 2, ecPerBlock: 16, b1Count: 1, b1Data: 28, b2Count: 0, b2Data: 0, align: [6, 18] },
  { version: 3, ecPerBlock: 26, b1Count: 1, b1Data: 44, b2Count: 0, b2Data: 0, align: [6, 22] },
  { version: 4, ecPerBlock: 18, b1Count: 2, b1Data: 32, b2Count: 0, b2Data: 0, align: [6, 26] },
  { version: 5, ecPerBlock: 24, b1Count: 2, b1Data: 43, b2Count: 0, b2Data: 0, align: [6, 30] },
  { version: 6, ecPerBlock: 16, b1Count: 4, b1Data: 27, b2Count: 0, b2Data: 0, align: [6, 34] },
  { version: 7, ecPerBlock: 18, b1Count: 4, b1Data: 31, b2Count: 0, b2Data: 0, align: [6, 22, 38] },
  { version: 8, ecPerBlock: 22, b1Count: 2, b1Data: 38, b2Count: 2, b2Data: 39, align: [6, 24, 42] },
  { version: 9, ecPerBlock: 22, b1Count: 3, b1Data: 36, b2Count: 2, b2Data: 37, align: [6, 26, 46] },
  { version: 10, ecPerBlock: 26, b1Count: 4, b1Data: 43, b2Count: 1, b2Data: 44, align: [6, 28, 50] }
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j++) {
      res[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return res;
}

function encodeDataCodewords(bytes: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const totalDataCw = spec.b1Count * spec.b1Data + spec.b2Count * spec.b2Data;
  const totalBits = totalDataCw * 8;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, spec.version >= 10 ? 16 : 8);
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

  const termLen = Math.min(4, totalBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const out = new Uint8Array(totalDataCw);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | bits[i + k];
    out[byteIdx++] = b;
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (byteIdx < totalDataCw) {
    out[byteIdx++] = padBytes[padIdx % 2];
    padIdx++;
  }
  return out;
}

function buildFinalCodewords(dataCw: Uint8Array, spec: QrVersionSpec): number[] {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < spec.b1Count; i++) {
    const blk = dataCw.subarray(offset, offset + spec.b1Data);
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEc(blk, spec.ecPerBlock));
    offset += spec.b1Data;
  }
  for (let i = 0; i < spec.b2Count; i++) {
    const blk = dataCw.subarray(offset, offset + spec.b2Data);
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEc(blk, spec.ecPerBlock));
    offset += spec.b2Data;
  }

  const out: number[] = [];
  const maxDataLen = Math.max(spec.b1Data, spec.b2Data);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) out.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ec of ecBlocks) out.push(ec[i]);
  }
  return out;
}

function computeFormatBits(mask: number): number {
  // ECC Level M = 00
  const data = mask & 0x7; // (0 << 3) | mask
  let rem = data << 10;
  const poly = 0x537;
  for (let bit = 14; bit >= 10; bit--) {
    if ((rem >>> bit) & 1) rem ^= poly << (bit - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  const poly = 0x1f25;
  for (let bit = 17; bit >= 12; bit--) {
    if ((rem >>> bit) & 1) rem ^= poly << (bit - 12);
  }
  return (version << 12) | rem;
}

function drawFunctionPatterns(spec: QrVersionSpec) {
  const size = spec.version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r][c] = dark;
    isFunction[r][c] = true;
  };

  const drawFinder = (top: number, left: number) => {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const dist = Math.max(Math.abs(dy - 3), Math.abs(dx - 3));
        const dark = dist !== 2 && dist !== 4;
        setFn(top + dy, left + dx, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment patterns
  const pts = spec.align;
  for (const r of pts) {
    for (const c of pts) {
      if (isFunction[r][c]) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const dist = Math.max(Math.abs(dy), Math.abs(dx));
          setFn(r + dy, c + dx, dist !== 1);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Dark module & reserve format info strips
  setFn(size - 8, 8, true);
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      isFunction[8][i] = true;
      isFunction[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunction[8][size - 1 - i] = true;
    if (i < 7) isFunction[size - 1 - i][8] = true;
  }

  // Version info (version >= 7)
  if (spec.version >= 7) {
    const vBits = computeVersionBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const dark = Boolean((vBits >>> i) & 1);
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFn(a, b, dark);
      setFn(b, a, dark);
    }
  }

  return { size, modules, isFunction };
}

function applyMaskAndFormat(
  baseModules: boolean[][],
  isFunction: boolean[][],
  size: number,
  mask: number
): boolean[][] {
  const mat = baseModules.map((row) => [...row]);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isFunction[r][c]) continue;
      let invert = false;
      if (mask === 0) invert = (r + c) % 2 === 0;
      else if (mask === 1) invert = r % 2 === 0;
      else if (mask === 2) invert = c % 3 === 0;
      else if (mask === 3) invert = (r + c) % 3 === 0;
      else if (mask === 4) invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      else if (mask === 5) invert = ((r * c) % 2) + ((r * c) % 3) === 0;
      else if (mask === 6) invert = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      else invert = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      if (invert) mat[r][c] = !mat[r][c];
    }
  }

  const fmt = computeFormatBits(mask);
  for (let i = 0; i < 15; i++) {
    const bit = Boolean((fmt >>> i) & 1);
    // Horizontal & vertical strips
    if (i < 6) mat[i][8] = bit;
    else if (i < 8) mat[i + 1][8] = bit;
    else mat[size - 15 + i][8] = bit;

    if (i < 8) mat[8][size - 1 - i] = bit;
    else if (i < 9) mat[8][15 - i] = bit;
    else mat[8][14 - i] = bit;
  }
  return mat;
}

function penaltyScore(mat: boolean[][], size: number): number {
  let score = 0;
  // Rule 1: horizontal/vertical runs >= 5
  for (let r = 0; r < size; r++) {
    let runH = 1;
    let runV = 1;
    for (let c = 1; c < size; c++) {
      if (mat[r][c] === mat[r][c - 1]) {
        runH++;
        if (runH === 5) score += 3;
        else if (runH > 5) score += 1;
      } else runH = 1;

      if (mat[c][r] === mat[c - 1][r]) {
        runV++;
        if (runV === 5) score += 3;
        else if (runV > 5) score += 1;
      } else runV = 1;
    }
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = mat[r][c];
      if (mat[r][c + 1] === v && mat[r + 1][c] === v && mat[r + 1][c + 1] === v) score += 3;
    }
  }
  // Rule 3: dark proportion
  let darkCount = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) if (mat[r][c]) darkCount++;
  }
  const pct = (darkCount * 100) / (size * size);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

export function generateQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const spec = VERSION_SPECS.find((s) => {
    const capBits = (s.b1Count * s.b1Data + s.b2Count * s.b2Data) * 8;
    const headerBits = 4 + (s.version >= 10 ? 16 : 8);
    return headerBits + bytes.length * 8 <= capBits;
  });
  if (!spec) {
    throw new Error('QR payload exceeds supported length');
  }

  const dataCw = encodeDataCodewords(bytes, spec);
  const finalCw = buildFinalCodewords(dataCw, spec);
  const { size, modules, isFunction } = drawFunctionPatterns(spec);

  // Zig-zag bit placement
  let bitIdx = 0;
  const totalBits = finalCw.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const upward = ((right + 1) & 2) === 0;
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunction[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          const cw = finalCw[bitIdx >>> 3];
          dark = Boolean((cw >>> (7 - (bitIdx & 7))) & 1);
          bitIdx++;
        }
        modules[r][c] = dark;
      }
    }
  }

  let bestMat = modules;
  let bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    const cand = applyMaskAndFormat(modules, isFunction, size, m);
    const sc = penaltyScore(cand, size);
    if (sc < bestScore) {
      bestScore = sc;
      bestMat = cand;
    }
  }
  return bestMat;
}

export function qrMatrixToSvgString(matrix: boolean[][], margin = 3): string {
  const n = matrix.length;
  const total = n + margin * 2;
  const paths: string[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c]) {
        paths.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${paths.join('')}" fill="#0f172a"/></svg>`;
}
