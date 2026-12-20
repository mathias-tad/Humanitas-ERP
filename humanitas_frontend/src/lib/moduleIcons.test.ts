import { existsSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { MODULE_ICON_MAP, getModuleIconPath } from './moduleIcons';

describe('moduleIcons', () => {
  it('every mapping points to a WebP file that exists in public/', () => {
    const publicDir = join(process.cwd(), 'public/module-icons');
    for (const [key, filename] of Object.entries(MODULE_ICON_MAP)) {
      const filePath = join(publicDir, `${filename}.webp`);
      expect(existsSync(filePath), `${key} → ${filename}.webp missing`).toBe(true);
    }
  });

  it('top-level ERP modules all have icons', () => {
    const modules = ['hrms', 'pms', 'products', 'inventory', 'purchasing', 'sales', 'crm', 'pos', 'accounting', 'fleet', 'ai', 'system'];
    for (const m of modules) {
      expect(getModuleIconPath(m), `${m} should have an icon`).toBeTruthy();
    }
  });

  it('returns null for unknown keys', () => {
    expect(getModuleIconPath('nonexistent_module')).toBeNull();
  });

  it('path format is correct', () => {
    const path = getModuleIconPath('hrms');
    expect(path).toBe('/module-icons/hrms.webp');
  });
});
