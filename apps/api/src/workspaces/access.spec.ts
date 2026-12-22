import { describe, expect, it } from 'vitest';

import { canSee, checkChange, seen } from './access.js';
import { Problem } from './problem.js';

const lead = { userId: 'lead', role: 'SUPERVISOR' as const, branch: null };
const osu = { userId: 'ama', role: 'STAFF' as const, branch: 'Osu' };
const nowhere = { userId: 'kofi', role: 'VIEWER' as const, branch: null };

describe('branch access', () => {
  it('shows supervisors everything and others their branch and no branch', () => {
    expect(seen(lead)).toEqual({});
    expect(seen(osu)).toEqual({ OR: [{ branch: null }, { branch: 'Osu' }] });
    expect(seen(nowhere)).toEqual({ OR: [{ branch: null }] });
    expect(canSee(lead, { branch: 'Kumasi' })).toBe(true);
    expect(canSee(osu, { branch: 'Osu' })).toBe(true);
    expect(canSee(osu, { branch: null })).toBe(true);
    expect(canSee(osu, { branch: 'Kumasi' })).toBe(false);
    expect(canSee(nowhere, { branch: 'Osu' })).toBe(false);
  });

  it('lets staff change unassigned work and their own, and viewers nothing', () => {
    expect(() => checkChange(osu, { assigneeId: null })).not.toThrow();
    expect(() => checkChange(osu, { assigneeId: 'ama' })).not.toThrow();
    expect(() => checkChange(osu, { assigneeId: 'lead' })).toThrow(Problem);
    expect(() => checkChange(lead, { assigneeId: 'ama' })).not.toThrow();
    expect(() => checkChange(nowhere, { assigneeId: null })).toThrow(Problem);
  });
});
