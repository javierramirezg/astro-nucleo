/**
 * Motor de color del sistema de diseño.
 *
 * Convierte entre sRGB y OKLCH sin dependencias externas y deriva la paleta
 * semántica completa (claro y oscuro) a partir de dos colores de marca.
 *
 * Se trabaja en OKLCH porque la luminosidad (L) es perceptualmente uniforme:
 * bajar L en 0.1 aclara u oscurece lo mismo en un turquesa que en un rojo.
 * Con HSL eso no se cumple y las escalas derivadas salen descompensadas.
 */

// ─── sRGB ↔ OKLab ───────────────────────────────────────────────────────────

const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));

/** Componente sRGB (0-1) → lineal. */
const toLinear = (c) =>
  c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

/** Componente lineal → sRGB (0-1). */
const toGamma = (c) =>
  c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;

/**
 * "#0e7c86" | "#fff" | "0e7c86" → { r, g, b } en 0-1.
 * @throws {Error} si el formato no es un hex de 3 o 6 dígitos.
 */
export function hexToRgb(hex) {
  const raw = String(hex).trim().replace(/^#/, "");
  const full =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;

  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    throw new Error(`Color no válido: "${hex}". Usa formato #rrggbb o #rgb.`);
  }

  return {
    r: parseInt(full.slice(0, 2), 16) / 255,
    g: parseInt(full.slice(2, 4), 16) / 255,
    b: parseInt(full.slice(4, 6), 16) / 255,
  };
}

export function rgbToHex({ r, g, b }) {
  const hex = (c) =>
    Math.round(clamp(c) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/** sRGB (0-1) → OKLab. Matrices de Björn Ottosson. */
function rgbToOklab({ r, g, b }) {
  const lr = toLinear(r);
  const lg = toLinear(g);
  const lb = toLinear(b);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

/** OKLab → sRGB (0-1), sin recortar. */
function oklabToRgbRaw({ L, a, b }) {
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
  const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
  const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);

  return {
    r: toGamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: toGamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: toGamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  };
}

// ─── OKLCH ──────────────────────────────────────────────────────────────────

/** hex → { L (0-1), C (0-~0.4), h (0-360) }. */
export function hexToOklch(hex) {
  const { L, a, b } = rgbToOklab(hexToRgb(hex));
  const C = Math.sqrt(a * a + b * b);
  // Un croma casi nulo hace que el tono sea ruido numérico; lo fijamos a 0.
  const h = C < 1e-6 ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  return { L, C, h };
}

/**
 * OKLCH → hex dentro de la gama sRGB.
 *
 * Si el color cae fuera de gama se reduce el croma por bisección conservando
 * L y h. Es lo que preserva la identidad de la marca: preferimos un turquesa
 * algo menos saturado a uno que vira de tono al recortarse por canal.
 */
export function oklchToHex({ L, C, h }) {
  const Lc = clamp(L);
  const rad = (h * Math.PI) / 180;

  const at = (chroma) =>
    oklabToRgbRaw({
      L: Lc,
      a: chroma * Math.cos(rad),
      b: chroma * Math.sin(rad),
    });

  const inGamut = ({ r, g, b }) =>
    r >= -1e-4 && r <= 1 + 1e-4 && g >= -1e-4 && g <= 1 + 1e-4 && b >= -1e-4 && b <= 1 + 1e-4;

  if (inGamut(at(C))) return rgbToHex(at(C));

  let lo = 0;
  let hi = Math.max(C, 0);
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(at(mid))) lo = mid;
    else hi = mid;
  }
  return rgbToHex(at(lo));
}

// ─── Contraste WCAG ─────────────────────────────────────────────────────────

function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** Ratio de contraste WCAG 2.1 entre dos hex. 1 = idéntico, 21 = negro/blanco. */
export function contrast(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Ajusta la L de `fg` hasta alcanzar `target` de contraste sobre `bg`.
 *
 * Se aleja del fondo en la dirección que más recorrido tiene (hacia negro si
 * el fondo es claro, hacia blanco si es oscuro). Si ni el extremo llega al
 * objetivo devuelve el mejor valor alcanzable en lugar de fallar: es preferible
 * un contraste 4.2 real a romper el build de un cliente por una décima.
 */
export function ensureContrast(fg, bg, target = 4.5) {
  if (contrast(fg, bg) >= target) return fg;

  const { L, C, h } = hexToOklch(fg);
  const bgIsLight = relativeLuminance(bg) > 0.18;
  const limit = bgIsLight ? 0 : 1;

  let best = fg;
  let bestRatio = contrast(fg, bg);

  // 40 pasos ≈ 2.5% de L cada uno: suficiente resolución, coste despreciable.
  for (let i = 1; i <= 40; i++) {
    const t = i / 40;
    const candidate = oklchToHex({ L: L + (limit - L) * t, C, h });
    const ratio = contrast(candidate, bg);

    if (ratio > bestRatio) {
      best = candidate;
      bestRatio = ratio;
    }
    if (ratio >= target) return candidate;
  }

  return best;
}

/** Blanco o negro, el que mejor contraste dé sobre `bg`. */
export function readableOn(bg) {
  return contrast("#ffffff", bg) >= contrast("#000000", bg) ? "#ffffff" : "#000000";
}

// ─── Utilidades de escala ───────────────────────────────────────────────────

/** Devuelve `hex` con la luminosidad fijada a `L` (0-1). */
export const withL = (hex, L) => {
  const c = hexToOklch(hex);
  return oklchToHex({ ...c, L: clamp(L) });
};

/** Devuelve `hex` con el croma multiplicado por `factor`. */
export const scaleC = (hex, factor) => {
  const c = hexToOklch(hex);
  return oklchToHex({ ...c, C: Math.max(0, c.C * factor) });
};

/** Mezcla perceptual de dos colores en OKLab. `t` = 0 → a, 1 → b. */
export function mix(a, b, t) {
  const ca = rgbToOklab(hexToRgb(a));
  const cb = rgbToOklab(hexToRgb(b));
  const raw = oklabToRgbRaw({
    L: ca.L + (cb.L - ca.L) * t,
    a: ca.a + (cb.a - ca.a) * t,
    b: ca.b + (cb.b - ca.b) * t,
  });
  return rgbToHex({ r: clamp(raw.r), g: clamp(raw.g), b: clamp(raw.b) });
}

/**
 * hex → `oklch(L% C h)` para CSS. Redondeo a una precisión que el ojo no
 * distingue (0,1 % de L, 0,001 de croma, 0,1° de tono) y que mantiene el
 * archivo generado legible y estable entre máquinas.
 */
export function oklchCss(hex) {
  const { L, C, h } = hexToOklch(hex);
  const r = (v, d) => Number(v.toFixed(d));
  // Sin croma el tono no significa nada: se escribe 0 para no arrastrar ruido.
  const hue = C < 0.0005 ? 0 : r(h, 1);
  return `oklch(${r(L * 100, 2)}% ${r(C, 4)} ${hue})`;
}

/** Inversa de `oklchCss`, para pruebas y para leer tokens ya generados. */
export function parseOklchCss(css) {
  const m = /^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(String(css).trim());
  if (!m) throw new Error(`No es un color oklch(): "${css}"`);
  return { L: Number(m[1]) / 100, C: Number(m[2]), h: Number(m[3]) };
}
