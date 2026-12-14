import { describe, expect, it } from 'vitest';
import { canSimulate, guidance, sampleOrder, preferences } from './onboarding';
import { STARTER_PRESETS } from '../data/starters';
import { compileEmailHtml } from '../compiler/compileEmail';

describe('Studio onboarding', () => {
  it('requires verified Test and Manage metadata for simulated requests', () => {
    const base = { connected: true, domains: [], keyScope: 'manage', keyKind: 'test' };
    expect(canSimulate(base)).toBe(true);
    for (const change of [
      { connected: false },
      { keyScope: 'read' },
      { keyKind: 'live' },
      { keyKind: undefined },
      { keyScope: undefined },
    ]) {
      expect(canSimulate({ ...base, ...change })).toBe(false);
    }
    expect(canSimulate(null)).toBe(false);
  });
  it('renders the sample with no unresolved merge fields', () => {
    const html = compileEmailHtml(STARTER_PRESETS[0].document(), { sampleValues: sampleOrder });
    expect(html).toContain('Sarah');
    expect(html).not.toContain('{{Order.');
  });
  it('does not show provider exception text', () => {
    for (const issue of ['invalid', 'access', 'credential', 'unavailable'] as const) {
      expect(guidance({ connected: false, domains: [], issue, error: 'raw exception' })).not.toContain(
        'raw exception',
      );
    }
  });
  it('does not require browser storage', () => {
    const prefs = preferences('example');
    prefs.write('step', '2');
    expect(prefs.read('step')).toBeNull();
  });
});
