/**
 * Motor de marca: del brief a los archivos que la web necesita.
 *
 *   brand/brief.json ──▶ src/styles/marca.css      tokens (@theme OKLCH, claro y oscuro)
 *                    ──▶ public/favicon.svg         icono (el del cliente o un marcador)
 *                    ──▶ public/favicon.ico         16/32/48 px
 *                    ──▶ public/apple-touch-icon.png 180 px, fondo opaco
 *                    ──▶ public/icon-192.png · icon-512.png
 *                    ──▶ public/og.jpg              tarjeta al compartir (1200×630)
 *                    ──▶ public/site.webmanifest
 *
 * Todo son artefactos: se sobrescriben y no se editan a mano.
 * Las funciones de aquí no escriben en disco: devuelven el contenido, y el CLI
 * (`nucleo marca`) decide si lo escribe o si solo comprueba (`--check`).
 */

import { createHash } from "node:crypto";
import { oklchCss, hexToOklch, contrast } from "./color.js";
import { auditPalette, derivePalette, deriveShape, deriveTypeScale } from "./tokens.js";
import { buildIco, initials, renderOgImage, renderPng } from "./ogImage.js";

/** Versión del generador: si cambia la salida para un mismo brief, se sube. */
export const VERSION_GENERADOR = 1;

export const SALIDAS = {
  css: "src/styles/marca.css",
  faviconSvg: "public/favicon.svg",
  ico: "public/favicon.ico",
  apple: "public/apple-touch-icon.png",
  icon192: "public/icon-192.png",
  icon512: "public/icon-512.png",
  og: "public/og.jpg",
  manifest: "public/site.webmanifest",
};

/** Texto en el idioma por defecto del brief. */
const txDef = (brief, t) => (typeof t === "string" ? t : (t?.[brief.idiomas[0]] ?? t?.es ?? ""));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ─── Paleta ─────────────────────────────────────────────────────────────────

/** Paletas clara y oscura en hex, con los overrides del brief aplicados. */
export function paletas(brief) {
  const { colors, shape } = brief.brand;
  const opts = {
    contrast: shape.contrast,
    tintHue: colors.neutral_tint ? hexToOklch(colors.neutral_tint).h : undefined,
    tintStrength: colors.neutral_tint ? 1.4 : 1,
  };
  return {
    light: { ...derivePalette(colors.primary, colors.secondary, "light", opts), ...colors.overrides.light },
    dark: { ...derivePalette(colors.primary, colors.secondary, "dark", opts), ...colors.overrides.dark },
  };
}

/** Avisos de contraste sobre la paleta final (overrides incluidos). */
export function avisosContraste(pal) {
  return [...auditPalette(pal.light, "light"), ...auditPalette(pal.dark, "dark")].map(
    (w) => `Contraste insuficiente en modo ${w.mode}: ${w.label} (${w.pair}) = ${w.ratio}:1, mínimo ${w.min}:1.`,
  );
}

// ─── CSS ────────────────────────────────────────────────────────────────────

const bloque = (selector, entries, indent = "  ") => [
  `${selector} {`,
  ...Object.entries(entries).map(([k, v]) => `${indent}${k}: ${v};`),
  "}",
];

/**
 * `src/styles/marca.css`. La web lo importa detrás de Tailwind:
 *
 *   @import "tailwindcss";
 *   @import "./marca.css";
 */
export function construirCss(brief, pal, huellaTxt) {
  const shape = deriveShape(brief.brand.shape, brief.brand.motion);
  const type = deriveTypeScale(brief.brand.fonts.scale);
  const L = [
    "/**",
    " * GENERADO por `nucleo marca` desde brand/brief.json. No editar a mano.",
    ` * huella: ${huellaTxt}`,
    " */",
    "",
    "/* Los componentes del núcleo usan estas mismas utilidades: Tailwind tiene que verlos. */",
    '@source "../../node_modules/@miwebpymes/nucleo/src";',
    "",
    "@theme {",
    "  /* ── Color (modo claro) ── */",
  ];
  for (const [token, hex] of Object.entries(pal.light)) L.push(`  --color-${token}: ${oklchCss(hex)};`);

  L.push("", "  /* ── Tipografía ── */");
  for (const [k, v] of Object.entries(type)) L.push(`  ${k}: ${v};`);

  L.push("", "  /* ── Forma ── */");
  for (const [k, v] of Object.entries(shape.radius)) L.push(`  ${k}: ${v};`);

  L.push("", "  /* ── Elevación ── */");
  for (const [k, v] of Object.entries(shape.elevation)) if (k !== "--shadow-alpha") L.push(`  ${k}: ${v};`);

  L.push("", "  /* ── Layout y movimiento ── */");
  L.push(`  --container-site: ${shape.layout["--container-max"]};`);
  L.push(`  --ease-brand: ${shape.motion["--ease"]};`);
  L.push("}", "");

  // Las fuentes las autoaloja Astro (<Font>) en estas variables, con sus fallbacks métricos.
  L.push(
    "/* Fuentes: las variables las define <Font> de Astro (integración nucleo). */",
    "@theme inline {",
    "  --font-heading: var(--fuente-titulos);",
    "  --font-body: var(--fuente-texto);",
    "}",
    "",
  );

  L.push(
    ...bloque(":root", {
      "color-scheme": "light",
      "--shadow-alpha": shape.elevation["--shadow-alpha"],
      ...shape.spacing,
      "--border-width": shape.layout["--border-width"],
      "--duration-fast": shape.motion["--duration-fast"],
      "--duration-base": shape.motion["--duration-base"],
      "--duration-slow": shape.motion["--duration-slow"],
    }),
    "",
  );

  if (brief.brand.dark_mode !== "none") {
    const oscuro = {
      "color-scheme": "dark",
      "--shadow-alpha": Math.min(1, Number(shape.elevation["--shadow-alpha"]) * 5.5).toFixed(2),
    };
    for (const [token, hex] of Object.entries(pal.dark))
      if (hex !== pal.light[token]) oscuro[`--color-${token}`] = oklchCss(hex);

    L.push("/* Modo oscuro: los tokens cambian de VALOR, nunca de nombre. */");
    L.push(...bloque(".dark", oscuro), "");
    if (brief.brand.dark_mode === "auto") {
      L.push("@media (prefers-color-scheme: dark) {");
      L.push(...bloque(":root:not(.light)", oscuro).map((l) => `  ${l}`));
      L.push("}", "");
    }
  }

  L.push(
    "@media (prefers-reduced-motion: reduce) {",
    "  :root {",
    "    --duration-fast: 0ms;",
    "    --duration-base: 0ms;",
    "    --duration-slow: 0ms;",
    "  }",
    "}",
  );
  return L.join("\n") + "\n";
}

// ─── Iconos y manifest ──────────────────────────────────────────────────────

/** Marcador con las iniciales: para enseñar la web mientras llega el logo. */
export function faviconMarcador(brief, pal) {
  const p = pal.light;
  const text = initials(brief.business.name);
  const radius = { sharp: 0, soft: 12, rounded: 20, pill: 32 }[brief.brand.shape.radius] ?? 12;
  const f = brief.brand.fonts.headings;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${esc(brief.business.name)}">`,
    `  <rect width="64" height="64" rx="${radius}" fill="${p.brand}"/>`,
    `  <text x="32" y="33" fill="${p["on-brand"]}" font-family="${esc(f.family)}, ${esc(f.fallbacks.join(", "))}"`,
    `        font-size="${text.length > 1 ? 26 : 34}" font-weight="700" text-anchor="middle" dominant-baseline="central">${esc(text)}</text>`,
    "</svg>",
    "",
  ].join("\n");
}

export function construirManifest(brief) {
  const { business } = brief;
  const color = brief.brand.theme_color ?? brief.brand.colors.primary;
  return (
    JSON.stringify(
      {
        name: business.name,
        short_name: business.name.length > 12 ? business.name.split(" ")[0] : business.name,
        description: txDef(brief, business.claim),
        lang: brief.idiomas[0],
        start_url: "/",
        display: "browser",
        background_color: paletas(brief).light.surface,
        theme_color: color,
        icons: [
          { src: "/favicon.svg", sizes: "any", type: "image/svg+xml" },
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
      null,
      2,
    ) + "\n"
  );
}

// ─── Huella ─────────────────────────────────────────────────────────────────

/**
 * Huella de todo lo que influye en la salida. Va escrita en marca.css: con ella
 * `--check` sabe si las imágenes están al día sin comparar bytes de PNG/JPEG,
 * que cambian entre sistemas operativos aunque se vean idénticos.
 */
export function huella(brief, archivos) {
  const h = createHash("sha256");
  h.update(
    JSON.stringify({
      v: VERSION_GENERADOR,
      brand: brief.brand,
      idiomas: brief.idiomas,
      name: brief.business.name,
      claim: brief.business.claim,
      sector: brief.business.sector,
      domain: brief.business.domain,
    }),
  );
  for (const [ruta, contenido] of Object.entries(archivos)) {
    h.update(ruta);
    h.update(contenido ?? "∅");
  }
  return h.digest("hex").slice(0, 16);
}

// ─── Orquestación ───────────────────────────────────────────────────────────

/**
 * @param {object} brief Brief validado.
 * @param {(ruta: string) => Buffer | null} leer Lee un archivo de la web (null si no existe).
 */
export async function generarMarca(brief, leer) {
  const pal = paletas(brief);
  const avisos = avisosContraste(pal);
  const assets = brief.brand.assets;

  const archivosCliente = {};
  for (const k of ["logo", "favicon", "og_image"]) if (assets[k]) archivosCliente[assets[k]] = leer(assets[k]);
  const hu = huella(brief, archivosCliente);

  const favCliente = assets.favicon ? leer(assets.favicon) : null;
  if (assets.favicon && !favCliente) avisos.push(`No existe ${assets.favicon}: se usa el marcador con iniciales.`);
  if (!favCliente) avisos.push("Sin favicon del cliente: se ha generado un marcador con las iniciales. Sustitúyelo antes de entregar.");
  const favicon = favCliente ? favCliente.toString("utf8") : faviconMarcador(brief, pal);

  const textos = {
    [SALIDAS.css]: construirCss(brief, pal, hu),
    [SALIDAS.faviconSvg]: favicon,
    [SALIDAS.manifest]: construirManifest(brief),
  };

  /** Rasterizado (lento): solo cuando hay que escribir. */
  const binarios = async () => {
    const fondo = pal.light.brand;
    const png = (s, bg) => renderPng(favicon, s, bg);
    const out = {
      [SALIDAS.ico]: buildIco(await Promise.all([16, 32, 48].map(async (size) => ({ size, png: await png(size) })))),
      [SALIDAS.apple]: await png(180, fondo),
      [SALIDAS.icon192]: await png(192),
      [SALIDAS.icon512]: await png(512),
    };
    const ogCliente = assets.og_image ? leer(assets.og_image) : null;
    if (ogCliente) {
      const { default: sharp } = await import("sharp");
      out[SALIDAS.og] = await sharp(ogCliente).resize(1200, 630, { fit: "cover" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    } else {
      const og = await renderOgImage(brief, pal.light);
      out[SALIDAS.og] = og.buffer;
      if (og.note) avisos.push(og.note);
    }
    return out;
  };

  return { paletas: pal, huella: hu, textos, binarios, avisos };
}

/** Pares de contraste para el informe del CLI. */
export function informeContraste(pal) {
  return [
    ["texto sobre fondo", "on-surface", "surface"],
    ["titular sobre fondo", "on-surface-strong", "surface"],
    ["botón primario", "on-brand", "brand"],
    ["enlace de marca", "brand-ink", "surface"],
  ].map(([label, fg, bg]) => ({
    label,
    claro: contrast(pal.light[fg], pal.light[bg]),
    oscuro: contrast(pal.dark[fg], pal.dark[bg]),
  }));
}
