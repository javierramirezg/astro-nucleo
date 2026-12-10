/**
 * Derivación de tokens del sistema de diseño.
 *
 * A partir de dos colores de marca y cuatro decisiones de forma se genera el
 * conjunto completo de tokens para modo claro y oscuro. Los componentes nunca
 * mencionan un color concreto ni un modo: usan `bg-surface`, `text-on-surface`,
 * `rounded-md`. Cambiar de cliente es cambiar el brief.
 */

import {
  contrast,
  ensureContrast,
  hexToOklch,
  mix,
  oklchToHex,
  readableOn,
  scaleC,
} from "./color.js";

// ─── Escalas de forma ───────────────────────────────────────────────────────

/** Radio base por personalidad. El resto de la escala se deriva de él. */
const RADIUS = {
  sharp: 0,
  soft: 8,
  rounded: 16,
  pill: 28,
};

/** Padding vertical de sección en rem [móvil, escritorio]. */
const DENSITY = {
  compact: { section: [3, 4], sectionSm: [2, 2.5], gap: 1.5 },
  comfortable: { section: [4.5, 7], sectionSm: [3, 4.5], gap: 2 },
  airy: { section: [6, 10], sectionSm: [4, 6], gap: 3 },
};

/** Grosor de borde en px. */
const BORDERS = { none: 0, hairline: 1, strong: 2 };

/** Opacidad de la sombra base. `flat` desactiva las sombras por completo. */
const ELEVATION = { flat: 0, soft: 0.08, lifted: 0.16 };

/**
 * Niveles de contraste.
 *
 * `shift` desplaza la luminosidad de los textos respecto a la rampa base:
 * positivo los acerca al fondo, negativo los aleja. Es lo que produce la
 * diferencia visible entre niveles.
 *
 * Los objetivos WCAG que le siguen son un **suelo de seguridad**, no el
 * mecanismo: garantizan que ningún desplazamiento deje un texto por debajo de
 * AA. Confiar solo en ellos hacía que `gentle` y `normal` dieran exactamente el
 * mismo resultado, porque la rampa ya superaba ambos mínimos por su cuenta.
 *
 * `gentle` sigue cumpliendo AA (4.5) para texto de párrafo: lo que se relaja es
 * la contundencia de los titulares, no la legibilidad.
 */
const CONTRAST = {
  gentle: { body: 4.5, strong: 4.5, muted: 4.5, ink: 4.5, shift: 0.07 },
  normal: { body: 4.5, strong: 4.5, muted: 4.5, ink: 4.5, shift: 0 },
  high: { body: 7, strong: 7, muted: 5.5, ink: 5.5, shift: -0.09 },
};

const MOTION = {
  none: { base: 0, slow: 0, fast: 0 },
  subtle: { base: 1, slow: 1.6, fast: 0.6 },
  expressive: { base: 1.3, slow: 2.2, fast: 0.75 },
};

// ─── Paleta ─────────────────────────────────────────────────────────────────

/**
 * Rampa de referencia por modo: [luminosidad OKLCH, factor de tinte].
 *
 * Los valores están calibrados contra sistemas de referencia (GitHub, Linear,
 * Tailwind slate) para caer dentro del rango que la gente reconoce como
 * "fondo de producto" y no como negro puro o blanco clínico.
 *
 * El tinte crece con la profundidad visual: la superficie de página es casi
 * neutra, los bordes admiten más color porque es donde el tinte se lee como
 * intención de marca y no como una pantalla mal calibrada.
 */
const RAMP = {
  light: {
    surface: [0.982, 0.5], //  ≈ #f8fafc de referencia
    raised: [0.958, 1.0],
    sunken: [0.936, 1.2],
    inverse: [0.2, 1.4],
    onInverse: [0.97, 0.5],
    body: [0.46, 1.6],
    strong: [0.24, 1.8],
    muted: [0.58, 1.4],
    border: [0.885, 1.6],
    borderStrong: [0.8, 1.6],
    subtle: [0.95, 1.0],
  },
  dark: {
    surface: [0.185, 1.1], //  ≈ #0d1117 de referencia
    raised: [0.235, 1.2],
    sunken: [0.15, 1.0],
    inverse: [0.95, 0.5],
    onInverse: [0.22, 1.4],
    body: [0.78, 1.2],
    strong: [0.97, 0.6],
    muted: [0.63, 1.1],
    border: [0.3, 1.1],
    borderStrong: [0.4, 1.1],
    subtle: [0.27, 1.3],
  },
};

/** Colores de referencia de los estados, en OKLCH. */
const STATUS_HUES = {
  success: { L: 0.62, C: 0.16, h: 152 },
  warning: { L: 0.75, C: 0.16, h: 78 },
  danger: { L: 0.58, C: 0.2, h: 27 },
  info: { L: 0.62, C: 0.15, h: 245 },
};

/**
 * Neutro teñido con el tono de la marca.
 *
 * Un gris puro sobre una marca turquesa da el look "plantilla de Tailwind".
 * Un croma de 0.005-0.016 es imperceptible como color pero hace que fondos y
 * bordes pertenezcan visualmente a la misma familia que el logo.
 *
 * @param {number} hue   Tono en grados.
 * @param {[number, number]} step Entrada de RAMP: [luminosidad, factor de tinte].
 * @param {number} strength Multiplicador global del tinte (0 = gris puro).
 */
const clampL = (value) => Math.min(1, Math.max(0, value));

function neutral(hue, step, strength = 1) {
  const [L, tint] = step;
  return oklchToHex({ L, C: 0.01 * tint * strength, h: hue });
}

/**
 * Deriva la paleta completa de un modo.
 *
 * @param {string} primary   Hex del color de marca.
 * @param {string} secondary Hex del color de acento (CTA).
 * @param {"light"|"dark"} mode
 * @param {object} opts
 * @param {number} opts.tintHue      Tono del neutro (por defecto el del primary).
 * @param {number} opts.tintStrength 0 = grises puros, 1 = tinte de marca.
 * @param {"gentle"|"normal"|"high"} opts.contrast
 * @returns {Record<string, string>} Mapa token → hex.
 */
export function derivePalette(primary, secondary, mode, opts = {}) {
  const ramp = RAMP[mode];
  const target = CONTRAST[opts.contrast ?? "normal"];
  const hue = opts.tintHue ?? hexToOklch(primary).h;
  const tint = opts.tintStrength ?? 1;
  const isDark = mode === "dark";

  const n = (step) => neutral(hue, step, tint);

  /**
   * Igual que `n`, pero aplicando el desplazamiento del nivel de contraste.
   * En modo oscuro se invierte el signo: ahí "alejarse del fondo" significa
   * subir la luminosidad, no bajarla.
   */
  const nText = (step) => {
    const [L, tintFactor] = step;
    const shift = (target.shift ?? 0) * (isDark ? -1 : 1);
    return neutral(hue, [clampL(L + shift), tintFactor], tint);
  };

  const surface = n(ramp.surface);
  const surfaceRaised = n(ramp.raised);
  const surfaceSunken = n(ramp.sunken);
  const surfaceInverse = n(ramp.inverse);

  /**
   * Adapta un color de marca al modo.
   * En oscuro se sube la luminosidad y se baja el croma: un saturado puro
   * sobre fondo negro vibra y cansa la vista.
   */
  const adapt = (hex) => {
    if (!isDark) return hex;
    const c = hexToOklch(hex);
    return oklchToHex({ L: Math.max(c.L, 0.68), C: c.C * 0.86, h: c.h });
  };

  const brand = adapt(primary);
  const accent = adapt(secondary ?? primary);

  /** Versión legible como texto sobre `surface` (enlaces, iconos). */
  const ink = (hex) => ensureContrast(hex, surface, target.ink);

  /** Fondo tenue de marca: mismo tono, luminosidad de superficie. */
  const subtle = (hex) => {
    const c = hexToOklch(hex);
    return oklchToHex({ L: ramp.subtle[0], C: Math.min(c.C * 0.35, 0.05), h: c.h });
  };

  /** Estado hover: se aleja del fondo para reforzar la respuesta al puntero. */
  const hover = (hex) => {
    const c = hexToOklch(hex);
    return oklchToHex({ ...c, L: isDark ? c.L + 0.06 : c.L - 0.06 });
  };

  const status = Object.fromEntries(
    Object.entries(STATUS_HUES).flatMap(([name, base]) => {
      const solid = oklchToHex(
        isDark ? { ...base, L: Math.max(base.L, 0.7), C: base.C * 0.85 } : base,
      );
      return [
        [name, solid],
        [`${name}-subtle`, subtle(solid)],
        [`${name}-ink`, ensureContrast(solid, surface, target.ink)],
        [`on-${name}`, readableOn(solid)],
      ];
    }),
  );

  return {
    // Superficies
    surface,
    "surface-raised": surfaceRaised,
    "surface-sunken": surfaceSunken,
    "surface-inverse": surfaceInverse,

    // Texto sobre superficie
    "on-surface": ensureContrast(nText(ramp.body), surface, target.body),
    "on-surface-strong": ensureContrast(nText(ramp.strong), surface, target.strong),
    "on-surface-muted": ensureContrast(nText(ramp.muted), surface, target.muted),
    "on-inverse": n(ramp.onInverse),
    "on-inverse-muted": mix(n(ramp.onInverse), surfaceInverse, 0.35),

    // Marca
    brand,
    "brand-hover": hover(brand),
    "brand-subtle": subtle(brand),
    "brand-ink": ink(brand),
    "on-brand": readableOn(brand),

    // Acento / CTA
    accent,
    "accent-hover": hover(accent),
    "accent-subtle": subtle(accent),
    "accent-ink": ink(accent),
    "on-accent": readableOn(accent),

    // Estructura
    line: n(ramp.border),
    "line-strong": n(ramp.borderStrong),
    ring: brand,

    // Color base de las sombras. En claro es el neutro más oscuro (una sombra
    // gris pura sobre un fondo teñido se ve sucia); en oscuro, negro puro,
    // porque ahí la sombra funciona restando luz, no añadiendo gris.
    shadow: isDark ? "#000000" : n(ramp.strong),

    // Estados
    ...status,
  };
}

/**
 * Tokens no cromáticos: radios, espaciado, sombras, motion y contenedor.
 * Son iguales en ambos modos salvo las sombras, más opacas en oscuro.
 */
export function deriveShape(shape = {}, motion = {}) {
  const base = RADIUS[shape.radius] ?? RADIUS.soft;
  const density = DENSITY[shape.density] ?? DENSITY.comfortable;
  const borderWidth = BORDERS[shape.borders] ?? BORDERS.hairline;
  const shadowAlpha = ELEVATION[shape.elevation] ?? ELEVATION.soft;
  const speed = MOTION[motion.intensity] ?? MOTION.subtle;
  const duration = motion.duration ?? 200;

  // Con radio 0 toda la escala queda en 0: una marca "sharp" no tiene esquinas
  // redondeadas en ningún tamaño, ni siquiera en los avatares.
  const r = (factor) => (base === 0 ? "0px" : `${Math.round(base * factor)}px`);

  /**
   * Las sombras se expresan contra `--shadow-alpha`, que el generador
   * redefine en `.dark`. Un negro al 8% es invisible sobre un fondo oscuro,
   * así que el modo oscuro necesita bastante más opacidad para la misma
   * sensación de elevación.
   */
  const shadow = (y, blur, spread, weight) =>
    shadowAlpha === 0
      ? "none"
      : `0 ${y}px ${blur}px ${spread}px color-mix(in oklab, var(--color-shadow) ` +
        `calc(var(--shadow-alpha) * ${weight * 100}%), transparent)`;

  return {
    radius: {
      "--radius-xs": r(0.375),
      "--radius-sm": r(0.625),
      "--radius-md": r(1),
      "--radius-lg": r(1.5),
      "--radius-xl": r(2.25),
      "--radius-full": shape.radius === "sharp" ? "0px" : "9999px",
    },
    spacing: {
      "--space-section": `${density.section[0]}rem`,
      "--space-section-lg": `${density.section[1]}rem`,
      "--space-section-sm": `${density.sectionSm[0]}rem`,
      "--space-section-sm-lg": `${density.sectionSm[1]}rem`,
      "--space-gap": `${density.gap}rem`,
    },
    layout: {
      "--container-max": shape.container ?? "1320px",
      "--border-width": `${borderWidth}px`,
    },
    elevation: {
      "--shadow-alpha": String(shadowAlpha),
      "--shadow-sm": shadow(1, 2, 0, 0.75),
      "--shadow-md": shadow(4, 12, -2, 1),
      "--shadow-lg": shadow(12, 32, -8, 1.6),
    },
    motion: {
      "--duration-fast": `${Math.round(duration * speed.fast)}ms`,
      "--duration-base": `${Math.round(duration * speed.base)}ms`,
      "--duration-slow": `${Math.round(duration * speed.slow)}ms`,
      "--ease": motion.easing ?? "ease-out",
    },
  };
}

/**
 * Escala tipográfica modular.
 * `display_ratio` permite que los titulares grandes crezcan más rápido que el
 * resto sin descuadrar h4-h6, que es donde vive el texto de interfaz.
 */
export function deriveTypeScale({ base = 16, ratio = 1.2, display_ratio } = {}) {
  const displayRatio = display_ratio ?? ratio;
  const out = {
    "--text-base": `${base}px`,
    "--text-base-sm": `${(base * 0.9375).toFixed(2)}px`,
  };

  // h6→h4 con el ratio normal, h3→h1 con el de display.
  let size = ratio;
  for (let level = 6; level >= 1; level--) {
    out[`--text-h${level}`] = `${size.toFixed(4)}rem`;
    // En móvil se comprime la escala para que un h1 no ocupe la pantalla.
    out[`--text-h${level}-sm`] = `${(size * (level <= 2 ? 0.72 : 0.85)).toFixed(4)}rem`;
    size *= level <= 4 ? displayRatio : ratio;
  }

  return out;
}

/**
 * Comprueba que la paleta derivada cumple los mínimos de accesibilidad.
 * Devuelve los avisos en lugar de lanzar: un contraste bajo en un color de
 * marca es decisión del cliente, pero tiene que quedar registrado.
 */
export function auditPalette(palette, mode) {
  const checks = [
    ["on-surface", "surface", 4.5, "texto de párrafo"],
    ["on-surface-strong", "surface", 4.5, "titulares"],
    ["on-surface-muted", "surface", 4.5, "texto secundario"],
    ["on-brand", "brand", 4.5, "texto sobre botón primario"],
    ["on-accent", "accent", 4.5, "texto sobre botón de acento"],
    ["brand-ink", "surface", 4.5, "enlaces de marca"],
    ["on-inverse", "surface-inverse", 4.5, "texto sobre bloque invertido"],
    ["line", "surface", 1.3, "bordes visibles"],
  ];

  return checks
    .map(([fg, bg, min, label]) => ({
      mode,
      label,
      pair: `${fg} / ${bg}`,
      ratio: Number(contrast(palette[fg], palette[bg]).toFixed(2)),
      min,
    }))
    .filter((c) => c.ratio < c.min);
}

export { scaleC };
