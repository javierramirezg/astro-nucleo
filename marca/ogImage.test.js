/**
 * Pruebas de la tarjeta Open Graph y de la obtención de fuentes.
 *
 * La promesa: con la fuente disponible, el texto sale en trazos (igual en
 * cualquier máquina); sin ella, sale como `<text>` con sustitutas y nunca se
 * rompe. Sin red: la fuente es un doble de prueba.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildOgSvg, fitText } from "./ogImage.js";
import { idFontsource, pesoMasCercano } from "./fuentes.js";

const brief = {
  idiomas: ["es"],
  business: { name: "Alcor", claim: "Tu asesoría en Zaragoza, con nombre y apellidos", sector: "asesoría", domain: "https://alcor.example/" },
  brand: {
    fonts: {
      headings: { family: "Newsreader", fallbacks: ["Georgia", "serif"] },
      body: { family: "Public Sans", fallbacks: ["sans-serif"] },
    },
    shape: { radius: "soft" },
  },
};
const palette = {
  "surface-raised": "#ffffff", surface: "#fafafa", accent: "#aa6633", "brand-subtle": "#e0e8f0",
  brand: "#223355", "on-brand": "#ffffff", "on-surface-strong": "#111111", "on-surface-muted": "#555555",
};

/** Doble de una fuente de opentype.js: 0,5 em por carácter, sin glifo para "Ω". */
const fuenteFalsa = {
  unitsPerEm: 1000,
  ascender: 900,
  tables: { os2: { sCapHeight: 700 } },
  charToGlyphIndex: (c) => (c === "Ω" ? 0 : 1),
  getAdvanceWidth: (s, size) => s.length * size * 0.5,
  getPath: (s, x, y) => ({ toPathData: () => `M${x} ${y}h${s.length}` }),
};

describe("buildOgSvg", () => {
  it("sin fuentes, todo el texto va en <text> con la cascada de sustitutas", () => {
    const svg = buildOgSvg(brief, palette);
    assert.match(svg, /<text [^>]*font-family="'Newsreader', Georgia/);
    assert.doesNotMatch(svg, /<path /);
  });

  it("con fuentes, el texto va en trazos y no queda ningún <text>", () => {
    const svg = buildOgSvg(brief, palette, { titulos: fuenteFalsa, texto: fuenteFalsa });
    assert.doesNotMatch(svg, /<text /);
    assert.ok((svg.match(/<path /g) ?? []).length >= 5);
  });

  it("un carácter sin glifo en la fuente cae a <text> solo en ese texto", () => {
    const b = { ...brief, business: { ...brief.business, sector: "Ω estudio" } };
    const svg = buildOgSvg(b, palette, { titulos: fuenteFalsa, texto: fuenteFalsa });
    assert.equal((svg.match(/<text /g) ?? []).length, 1);
    assert.match(svg, />Ω estudio<\/text>/);
  });

  it("escapa el texto del brief en el <text> de reserva", () => {
    const b = { ...brief, business: { ...brief.business, name: "A & <B>" } };
    assert.match(buildOgSvg(b, palette), /A &amp; &lt;B&gt;/);
  });
});

describe("fitText", () => {
  const medir = (s, size) => s.length * size * 0.5;
  it("baja de cuerpo hasta que cabe en las líneas pedidas", () => {
    const { lines, size } = fitText("uno dos tres cuatro cinco seis", 300, 2, [60, 40, 20], medir);
    assert.ok(lines.length <= 2);
    assert.ok(lines.every((l) => medir(l, size) <= 300));
  });
  it("si no cabe ni al menor cuerpo, recorta con puntos suspensivos sin pasarse", () => {
    const { lines, size } = fitText("palabra ".repeat(40), 200, 1, [20], medir);
    assert.equal(lines.length, 1);
    assert.ok(lines[0].endsWith("…"));
    assert.ok(medir(lines[0], size) <= 200);
  });
});

describe("fuentes", () => {
  it("idFontsource convierte el nombre de familia en el id de Fontsource", () => {
    assert.equal(idFontsource("Public Sans"), "public-sans");
    assert.equal(idFontsource(" Playfair Display SC "), "playfair-display-sc");
  });
  it("pesoMasCercano elige el peso disponible más próximo (y el más grueso si empatan)", () => {
    assert.equal(pesoMasCercano([400, 600, 800], 700), 800);
    assert.equal(pesoMasCercano(["300", "500"], 400), 500);
    assert.equal(pesoMasCercano([400], 700), 400);
    assert.equal(pesoMasCercano([], 700), 700);
  });
});
