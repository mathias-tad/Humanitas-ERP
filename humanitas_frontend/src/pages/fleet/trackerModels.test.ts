import { describe, expect, it } from 'vitest';
import { TRACKER_MODELS, trackerModel, trackerTarget } from './trackerModels';

describe('tracker models', () => {
  it('never points a tracker at a port the ERP services use on the server', () => {
    const erpPorts = [5001, 5002, 5003, 5010, 5011];
    for (const m of TRACKER_MODELS) expect(erpPorts).not.toContain(m.port);
  });

  it('has unique keys and falls back to "other"', () => {
    expect(new Set(TRACKER_MODELS.map((m) => m.key)).size).toBe(TRACKER_MODELS.length);
    expect(trackerModel('nope').key).toBe('other');
  });

  it('tells where a tracker sends', () => {
    expect(trackerTarget(trackerModel('teltonika'), 'gps.example.com')).toBe('gps.example.com : 5027');
    expect(trackerTarget(trackerModel('phone'), 'x')).toMatch(/mobile app/);
  });
});
