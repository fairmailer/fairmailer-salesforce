import { describe, expect, it } from 'vitest';
import { canSimulate, guidance, sampleOrder, preferences } from './onboarding';
import { STARTER_PRESETS } from '../data/starters';
import { compileEmailHtml } from '../compiler/compileEmail';
import { parseInlineLine } from '../components/TokenField';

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
    for (const issue of ['invalid', 'wrong_app', 'plan', 'access', 'credential', 'unavailable'] as const) {
      expect(guidance({ connected: false, domains: [], issue, error: 'raw exception' })).not.toContain(
        'raw exception',
      );
    }
    expect(guidance({ connected: false, domains: [], issue: 'access', needsManageScope: true, statusCode: 403 }))
      .toContain('Send-only');
    expect(guidance({ connected: false, domains: [], issue: 'wrong_app', statusCode: 403 })).toContain('another app');
  });
  it('shows calm inviting copy on first-run credential state', () => {
    const msg = guidance({ connected: false, domains: [], issue: 'credential' }, true);
    expect(msg).toContain('Ready to design locally');
    const returningMsg = guidance({ connected: false, domains: [], issue: 'credential' }, false);
    expect(returningMsg).toContain('permission set');
  });
  it('parses inline bold, italic, and link formatting for canvas preview', () => {
    const tokens = parseInlineLine('Order **#1042** is *ready* — [track here](https://example.com)');
    expect(tokens).toEqual([
      { kind: 'text', text: 'Order ' },
      { kind: 'bold', text: '#1042' },
      { kind: 'text', text: ' is ' },
      { kind: 'italic', text: 'ready' },
      { kind: 'text', text: ' — ' },
      { kind: 'link', label: 'track here', url: 'https://example.com' },
    ]);
  });
  it('does not require browser storage', () => {
    const prefs = preferences('example');
    prefs.write('step', '2');
    expect(prefs.read('step')).toBeNull();
  });
});
