import { describe, expect, it } from 'vitest';
import { MODULE_ICON_FILES, moduleIconPath } from './moduleIcons';

// The picture files shipped in public/module-icons (resolved by Vite at test time).
const shipped = Object.keys(import.meta.glob('../../public/module-icons/*.webp')).map((p) => p.split('/').pop()!.replace('.webp', ''));

describe('module pictures', () => {
  it('every mapped picture exists in public/module-icons', () => {
    for (const file of Object.values(MODULE_ICON_FILES)) expect(shipped).toContain(file);
  });
  it('gives a path for catalog modules and none for unknown keys', () => {
    expect(moduleIconPath('purchasing')).toBe('/module-icons/purchase.webp');
    expect(moduleIconPath('nothing')).toBeNull();
  });
});
