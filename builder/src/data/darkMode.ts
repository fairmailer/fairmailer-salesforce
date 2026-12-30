function shift(value: string, text: boolean): string {
  const rgb = value.match(/\d+/g)?.slice(0, 3).map(Number);
  if (!rgb || rgb.length < 3 || /, 0\)$/.test(value)) return value;
  const grey = Math.max(...rgb) - Math.min(...rgb) < 45;
  if (grey) {
    const light = (rgb[0] + rgb[1] + rgb[2]) / 3;
    const next = Math.round(text ? 255 - light * 0.45 : 34 + (255 - light) * 0.6);
    return `rgb(${next},${next + (text ? 0 : 2)},${next + (text ? 0 : 6)})`;
  }
  return text ? `rgb(${rgb.map((c) => Math.round(c + (255 - c) * 0.45)).join(',')})` : value;
}

/** Mail apps differ, so this is close to a dark inbox rather than exact. */
export function darken(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const walk = (el: HTMLElement, onColor: boolean) => {
    const { style } = el;
    const fill = style.backgroundColor;
    let colored = onColor;
    if (fill && fill !== 'transparent') {
      const next = shift(fill, false);
      colored = next === fill;
      style.backgroundColor = next;
    }
    // Text on a colored button keeps its color, as mail apps leave the button alone.
    if (style.color && !colored) style.color = shift(style.color, true);
    for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const)
      if (style[`border${side}Color`] && !colored) style[`border${side}Color`] = shift(style[`border${side}Color`], false);
    for (const child of el.children) if (child instanceof HTMLElement || 'style' in child) walk(child as HTMLElement, colored);
  };
  walk(doc.body, false);
  return '<!DOCTYPE html>' + doc.documentElement.outerHTML;
}
