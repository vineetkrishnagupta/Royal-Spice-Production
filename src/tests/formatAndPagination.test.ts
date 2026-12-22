import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { parsePagination } from '../utils/pagination.js';

type FormatModule = {
  formatInrInWords: (amount: number | string | null | undefined) => string;
  formatPlaceOfSupply: (state?: string | null, gstin?: string | null) => string;
};

function loadFormatModule(): FormatModule {
  const absPath = path.resolve(process.cwd(), '..', 'fooder/src/utils/format.ts');
  const source = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true
    }
  });
  const mod = { exports: {} as FormatModule };
  const wrapper = `(function(exports, require, module) {\n${transpiled.outputText}\n})`;
  const compiledFn = vm.runInThisContext(wrapper, { filename: absPath }) as (
    exports: unknown,
    require: (id: string) => unknown,
    module: { exports: FormatModule }
  ) => void;
  compiledFn(mod.exports, () => ({}), mod);
  return mod.exports;
}

const { formatInrInWords, formatPlaceOfSupply } = loadFormatModule();

describe('Pagination Cap & Indian A4 Tax Invoice Formatting', () => {
  it('allows pagination limits up to 500 rows max and sanitizes invalid values', () => {
    expect(parsePagination({ page: 1, limit: 500 })).toEqual({
      page: 1,
      limit: 500,
      offset: 0,
      search: undefined
    });
    expect(parsePagination({ page: 2, limit: 250 })).toEqual({
      page: 2,
      limit: 250,
      offset: 250,
      search: undefined
    });
    expect(parsePagination({ page: 1, limit: 999 })).toEqual({
      page: 1,
      limit: 500,
      offset: 0,
      search: undefined
    });
    expect(parsePagination({ page: -3, limit: 0 }, 25)).toEqual({
      page: 1,
      limit: 25,
      offset: 0,
      search: undefined
    });
  });

  it('converts INR rupee & paisa amounts into Indian English words accurately', () => {
    expect(formatInrInWords(0)).toBe('Zero Rupees Only');
    expect(formatInrInWords(124.96)).toBe('One Hundred Twenty Four Rupees And Ninety Six Paisa Only');
    expect(formatInrInWords(1)).toBe('One Rupee Only');
    expect(formatInrInWords(150500)).toBe('One Lakh Fifty Thousand Five Hundred Rupees Only');
    expect(formatInrInWords(24500000.5)).toBe('Two Crore Forty Five Lakh Rupees And Fifty Paisa Only');
  });

  it('resolves GST state name and code for Place of Supply', () => {
    expect(formatPlaceOfSupply('Maharashtra', null)).toBe('Maharashtra (27)');
    expect(formatPlaceOfSupply('Uttar Pradesh', '09ABCDE1234F1Z5')).toBe('Uttar Pradesh (09)');
    expect(formatPlaceOfSupply('', '29ABCDE1234F1Z5')).toBe('State Code (29)');
    expect(formatPlaceOfSupply(null, null)).toBe('India');
  });
});
