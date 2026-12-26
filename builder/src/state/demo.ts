import { defaultBrand, recipes, starter } from '../data/automations';
import { STARTER_PRESETS } from '../data/starters';

/** Starter named by ?example=, or by data-example on the page. Unknown names use the page's own choice. */
export function findExample(...names: (string | null | undefined)[]) {
  for (const name of names) {
    if (!name) continue;
    const preset = STARTER_PRESETS.find((p) => p.id === name);
    if (preset) return preset;
    const recipe = recipes.find((r) => r.slug === name);
    if (recipe) return starter(recipe, { ...defaultBrand, company: 'Acme Industries' });
  }
}

export function demoExample() {
  const fallback = document.getElementById('root')?.getAttribute('data-example');
  return fallback ? findExample(new URLSearchParams(location.search).get('example'), fallback) : undefined;
}
