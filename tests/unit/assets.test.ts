import { describe, expect, it } from 'vitest';
import {
  assetFiles,
  readRecords,
  sha256,
  validateAssets,
  type AssetRecord,
} from '../../scripts/validate-assets';

describe('asset records', () => {
  it('cover every file in public/assets, unchanged, with clear rights', () => {
    expect(validateAssets(readRecords(), assetFiles(), sha256)).toEqual([]);
  });

  it('reject unknown files, unclear rights and changed files', () => {
    const [good] = readRecords();
    const path = good.files[0].path;
    const check = (r: Partial<AssetRecord>, files = [path], hash = () => good.files[0].sha256) =>
      validateAssets([{ ...good, ...r }], files, hash).join();
    expect(check({})).toBe('');
    expect(check({ commercialUse: 'unclear' })).toContain('commercialUse');
    expect(check({}, [path, 'public/assets/x.glb'])).toContain('no record');
    expect(check({}, [path], () => 'other')).toContain('changed');
    expect(check({ attribution: '' })).toContain('attribution');
  });
});
