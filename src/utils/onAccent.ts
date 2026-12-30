/** Relative luminance of a #rrggbb colour (WCAG 2). */
function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [n >> 16 & 255, n >> 8 & 255, n & 255].map(c => c / 255)
    .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast of two #rrggbb colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Text colour on the accent: white as long as it stays readable, otherwise near black.
 * Not simply the higher contrast: the blue of the light theme (4.1 with white) keeps white.
 */
export function onAccent(accent: string): string {
  return contrast(accent, '#ffffff') >= 4 ? '#ffffff' : '#06121c';
}
