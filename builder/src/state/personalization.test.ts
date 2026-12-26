import { describe, it, expect, vi } from 'vitest';
import { preferences } from './onboarding';
import { personalize, readFocus } from './personalization';
import { STARTER_PRESETS } from '../data/starters';
import { compileEmailHtml } from '../compiler/compileEmail';

describe('Workspace personalization', () => {
  const org = {
    primary: 'nonprofit_cloud' as const,
    hasAgentforceNonprofit: true,
    hasNpsp: false,
    hasStaffingAts: false,
    tags: [],
  };

  it('keeps preferences separate and ignores unknown values', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store) });
    try {
      preferences('a').write('focus', 'nonprofit');
      preferences('b').write('focus', 'unknown');
      expect(readFocus('a')).toBe('nonprofit');
      expect(readFocus('b')).toBeUndefined();
      preferences('b').write('focus', 'auto');
      expect(readFocus('b')).toBe('auto');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('respects explicit choices and restores detected preferences on skip', () => {
    expect(personalize('auto', org).picks[0].targetObject).toBe('GiftTransaction');
    expect(personalize('other', org).primary).toBe('b2b');
    expect(personalize('other', { ...org, primary: 'staffing_ats' }).picks[0].id).toBe('order-confirmation');
    expect(personalize('operations', org).primary).toBe('b2b');
    expect(personalize('staffing', org).primary).toBe('staffing_ats');
    expect(personalize('nonprofit', null).picks.map((p) => p.slug)).toEqual([
      'npsp-donation-receipt',
      'annual-household-statement',
    ]);
    expect(personalize('auto', null).example).toBeUndefined();
  });

  for (const [focus, profile] of [
    ['nonprofit', org],
    ['nonprofit', null],
    ['staffing', org],
    ['operations', org],
    ['other', org],
  ] as const) {
    it('populates the recommended example for ' + focus + ' ' + (profile?.primary ?? 'default'), () => {
      const { starters, picks, example } = personalize(focus, profile);
      expect(new Set(starters)).toEqual(new Set(STARTER_PRESETS));
      expect(starters[0]).toBe(picks[0]);
      const preset = picks[0];
      const html = compileEmailHtml(preset.document(), {
        preheader: preset.preheader,
        sampleValues: example?.values,
      });
      expect(html).toContain('Sarah');
      expect(html).not.toContain('{{');
    });
  }
});
