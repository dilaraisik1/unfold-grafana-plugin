interface RGB {
  r: number;
  g: number;
  b: number;
}

function parseHexColor(color: string): RGB | null {
  const trimmed = color.trim();
  const shortHex = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (shortHex) {
    const [r, g, b] = shortHex[1].split('').map((ch) => parseInt(ch + ch, 16));
    return { r, g, b };
  }
  const fullHex = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (fullHex) {
    const hex = fullHex[1];
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
    };
  }
  const rgbMatch = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(trimmed);
  if (rgbMatch) {
    return {
      r: Math.min(255, Number(rgbMatch[1])),
      g: Math.min(255, Number(rgbMatch[2])),
      b: Math.min(255, Number(rgbMatch[3])),
    };
  }
  return null;
}

export function withAlpha(color: string, alpha: number): string {
  const rgb = parseHexColor(color);
  if (!rgb) {
    return color;
  }
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

/**
 * Returns a high-contrast foreground color (#0f172a or #ffffff) for badges filled with `color`.
 */
export function getContrastTextColor(color: string): string {
  const rgb = parseHexColor(color);
  if (!rgb) {
    return '#0f172a';
  }
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const luminance = 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
  return luminance > 0.36 ? '#0f172a' : '#ffffff';
}

/**
 * Darkens a light accent color when used for small text on a light theme background.
 */
export function getReadableAccentForText(color: string, isDarkTheme: boolean): string {
  if (isDarkTheme) {
    return color;
  }
  const rgb = parseHexColor(color);
  if (!rgb) {
    return color;
  }
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  if (luminance <= 0.55) {
    return color;
  }
  // Darken bright accents (such as default lime #a3e635) so text remains accessible on light cards.
  const factor = 0.48;
  return `rgb(${Math.round(rgb.r * factor)}, ${Math.round(rgb.g * factor)}, ${Math.round(rgb.b * factor)})`;
}
