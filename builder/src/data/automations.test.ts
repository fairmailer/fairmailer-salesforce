import { describe, it, expect } from 'vitest';
import { recipes, starter, flowXml, defaultBrand } from './automations';
import { compileEmailHtml } from '../compiler/compileEmail';

describe('Automation drafts', () => {
  it('keeps all flows inactive and reuses the chosen design slug', () => {
    expect(new Set(recipes.map((r) => r.slug)).size).toBe(12);
    for (const recipe of recipes) {
      const xml = flowXml(recipe, 'team@example.org');
      expect(xml).toContain('<status>Draft</status>');
      expect(xml).toContain('$Record.' + recipe.recipient);
      expect(xml).toContain(recipe.slug);
      expect(xml).toContain(recipe.dateField ? '<timeSource>RecordField' : 'AsyncAfterCommit');
      const html = compileEmailHtml(
        starter(recipe, { ...defaultBrand, company: 'Example Brand' }).document(),
      );
      expect(html).toContain('Example Brand');
      expect(html).not.toContain('Acme Corp');
    }
  });
  it('escapes metadata and refuses invalid paths', () => {
    expect(flowXml({ ...recipes[1], name: 'A & B' }, 'a@b.co')).toContain('A &amp; B');
    expect(() => flowXml({ ...recipes[0], recipient: 'invalid<name' }, 'a@b.co')).toThrow();
    expect(() => flowXml(recipes[0], '')).toThrow();
  });
});
