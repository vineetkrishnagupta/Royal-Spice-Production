import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';

type QrModule = {
  generateQrMatrix: (text: string) => boolean[][];
  qrMatrixToSvgString: (matrix: boolean[][], margin?: number) => string;
};

type PlatformModule = {
  detectPlatformCapabilities: () => {
    os: 'mac' | 'windows' | 'linux';
    isTouchDevice: boolean;
    showShortcuts: boolean;
    shortcuts: { quickJump: string; search: string; kot: string; pay: string };
  };
};

function loadFrontendModule<T>(relFromRepoRoot: string, deps: Record<string, unknown> = {}): T {
  const absPath = path.resolve(process.cwd(), '..', relFromRepoRoot);
  const source = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true
    }
  });
  const mod = { exports: {} as T };
  const fakeRequire = (id: string) => {
    if (id in deps) return deps[id];
    throw new Error(`Unexpected module dependency in unit test: ${id}`);
  };
  const wrapper = `(function(exports, require, module) {\n${transpiled.outputText}\n})`;
  const compiledFn = vm.runInThisContext(wrapper, { filename: absPath }) as (
    exports: unknown,
    require: (id: string) => unknown,
    module: { exports: T }
  ) => void;
  compiledFn(mod.exports, fakeRequire, mod);
  return mod.exports;
}

const { generateQrMatrix, qrMatrixToSvgString } = loadFrontendModule<QrModule>(
  'fooder/src/utils/qrCode.ts'
);
const { detectPlatformCapabilities } = loadFrontendModule<PlatformModule>(
  'fooder/src/utils/platform.ts',
  {
    react: {
      useEffect: () => {},
      useState: (init: unknown) => [typeof init === 'function' ? (init as () => unknown)() : init, () => {}]
    }
  }
);

function expectFinderPattern(matrix: boolean[][], r0: number, c0: number) {
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const outer = r === 0 || r === 6 || c === 0 || c === 6;
      const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      expect(matrix[r0 + r][c0 + c]).toBe(outer || center);
    }
  }
}

describe('QR Code ISO/IEC 18004 Matrix Generator', () => {
  for (const label of ['short etbl token', 'full POS table URL']) {
    it(`produces a structurally valid QR matrix and SVG for ${label}`, () => {
      const payload =
        label === 'short etbl token'
          ? 'etbl_0123456789abcdef_t7'
          : 'https://pos.royalspice.example/app/pos?tableToken=etbl_A1B2C3D4E5F6_table_12_main_hall';

      const matrix = generateQrMatrix(payload);
      const size = matrix.length;

      expect(size).toBeGreaterThanOrEqual(21);
      expect(size).toBeLessThanOrEqual(57);
      expect((size - 21) % 4).toBe(0);
      for (const row of matrix) {
        expect(row.length).toBe(size);
      }

      // Three 7x7 finder patterns
      expectFinderPattern(matrix, 0, 0);
      expectFinderPattern(matrix, 0, size - 7);
      expectFinderPattern(matrix, size - 7, 0);

      // Fixed dark module beside bottom-left finder pattern
      expect(matrix[size - 8][8]).toBe(true);

      // Alternating timing patterns on row 6 and col 6
      for (let i = 8; i <= size - 9; i++) {
        expect(matrix[6][i]).toBe(i % 2 === 0);
        expect(matrix[i][6]).toBe(i % 2 === 0);
      }

      const svg = qrMatrixToSvgString(matrix, 3);
      expect(svg).toContain(`viewBox="0 0 ${size + 6} ${size + 6}"`);
      expect(svg).toContain('<path d="M');
      expect(svg).toContain('fill="#0f172a"');
    });
  }
});

describe('OS & Device Platform Shortcut Capabilities', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function mockEnv({
    userAgent,
    platform,
    maxTouchPoints = 0,
    coarsePointer = false,
    innerWidth = 1440
  }: {
    userAgent: string;
    platform: string;
    maxTouchPoints?: number;
    coarsePointer?: boolean;
    innerWidth?: number;
  }) {
    vi.stubGlobal('window', {
      innerWidth,
      matchMedia: () => ({ matches: coarsePointer })
    });
    vi.stubGlobal('navigator', {
      userAgent,
      platform,
      maxTouchPoints
    });
  }

  it('shows Apple shortcuts on macOS desktop', () => {
    mockEnv({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)',
      platform: 'MacIntel'
    });
    expect(detectPlatformCapabilities()).toEqual({
      os: 'mac',
      isTouchDevice: false,
      showShortcuts: true,
      shortcuts: { quickJump: '⌘K', search: '⌘/', kot: '⌥K', pay: '⌥P' }
    });
  });

  it('shows Ctrl/Function shortcuts on Windows desktop', () => {
    mockEnv({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      platform: 'Win32'
    });
    expect(detectPlatformCapabilities()).toEqual({
      os: 'windows',
      isTouchDevice: false,
      showShortcuts: true,
      shortcuts: { quickJump: 'Ctrl+K', search: 'F2', kot: 'F9', pay: 'F10' }
    });
  });

  it('hides shortcuts on iPad/touch tablets and phones', () => {
    mockEnv({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)',
      platform: 'MacIntel',
      maxTouchPoints: 5,
      coarsePointer: true,
      innerWidth: 1180
    });
    expect(detectPlatformCapabilities().showShortcuts).toBe(false);
    expect(detectPlatformCapabilities().isTouchDevice).toBe(true);

    mockEnv({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      platform: 'iPhone',
      maxTouchPoints: 5,
      coarsePointer: true,
      innerWidth: 390
    });
    expect(detectPlatformCapabilities().showShortcuts).toBe(false);
  });
});
