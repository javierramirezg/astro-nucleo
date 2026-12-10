/**
 * Pruebas de la derivación de tokens.
 *
 * Lo que se fija aquí es la promesa del sistema: **cualquier par de colores de
 * marca produce una paleta legible en claro y en oscuro**. Si eso deja de
 * cumplirse, el sitio de un cliente se publica con texto ilegible y nadie se
 * entera hasta que alguien lo mira.
 *
 *   node --test scripts/brand/
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { contrast, hexToOklch } from "./color.js";
import { auditPalette, derivePalette, deriveShape, deriveTypeScale } from "./tokens.js";

const MODES = ["light", "dark"];

/** Marcas de prueba: casos reales y los extremos que rompen los sistemas ingenuos. */
const BRANDS = [
  ["azul pizarra", "#2f4858", "#c9723f"],
  ["turquesa", "#0e7c86", "#f4a261"],
  ["marino", "#1d3557", "#c9a227"],
  ["terracota", "#a84d1c", null],
  ["rojo puro", "#ff0000", "#0000ff"],
  ["verde neón", "#00ff88", "#ff00ff"],
  ["amarillo", "#ffd700", "#000080"],
  ["casi negro", "#111111", "#eeeeee"],
  ["casi blanco", "#fafafa", "#333333"],
  ["magenta", "#ff00ff", "#00ff00"],
];

describe("derivePalette · contraste", () => {
  it("produce una paleta accesible para cualquier marca y modo", () => {
    for (const [nombre, primary, secondary] of BRANDS) {
      for (const mode of MODES) {
        const palette = derivePalette(primary, secondary, mode);
        const fallos = auditPalette(palette, mode);
        assert.equal(
          fallos.length,
          0,
          `${nombre} en ${mode}: ${fallos.map((f) => `${f.label} ${f.ratio}<${f.min}`).join(", ")}`,
        );
      }
    }
  });

  it("cumple AA en el texto de párrafo pase lo que pase", () => {
    for (const [nombre, primary, secondary] of BRANDS) {
      for (const mode of MODES) {
        const p = derivePalette(primary, secondary, mode);
        const ratio = contrast(p["on-surface"], p.surface);
        assert.ok(ratio >= 4.5, `${nombre}/${mode}: texto a ${ratio.toFixed(2)}:1`);
      }
    }
  });

  it("hace legible el texto sobre los botones", () => {
    for (const [nombre, primary, secondary] of BRANDS) {
      for (const mode of MODES) {
        const p = derivePalette(primary, secondary, mode);
        assert.ok(
          contrast(p["on-brand"], p.brand) >= 4.5,
          `${nombre}/${mode}: botón primario ilegible`,
        );
        assert.ok(
          contrast(p["on-accent"], p.accent) >= 4.5,
          `${nombre}/${mode}: botón de acento ilegible`,
        );
      }
    }
  });

  it("los tres niveles producen resultados distintos", () => {
    // Antes `gentle` y `normal` daban lo mismo: ambos objetivos WCAG quedaban
    // por debajo de lo que la rampa ya alcanzaba por su cuenta, así que el
    // ajuste no tenía efecto. Este test ancla que cada nivel se note.
    for (const mode of MODES) {
      const ratios = ["gentle", "normal", "high"].map((nivel) => {
        const p = derivePalette("#0e7c86", "#f4a261", mode, { contrast: nivel });
        return contrast(p["on-surface"], p.surface);
      });

      assert.ok(ratios[0] < ratios[1], `${mode}: gentle debería contrastar menos que normal`);
      assert.ok(ratios[1] < ratios[2], `${mode}: normal debería contrastar menos que high`);
      assert.ok(ratios[0] >= 4.5, `${mode}: gentle bajó de AA (${ratios[0].toFixed(2)})`);
    }
  });

  it("mantiene AA en todos los niveles y marcas", () => {
    for (const nivel of ["gentle", "normal", "high"]) {
      for (const [nombre, primary, secondary] of BRANDS) {
        for (const mode of MODES) {
          const p = derivePalette(primary, secondary, mode, { contrast: nivel });
          const ratio = contrast(p["on-surface"], p.surface);
          assert.ok(ratio >= 4.5, `${nombre}/${mode}/${nivel}: ${ratio.toFixed(2)}:1`);
        }
      }
    }
  });

  it("sube el contraste al pedir el nivel alto", () => {
    for (const [, primary, secondary] of BRANDS.slice(0, 4)) {
      const suave = derivePalette(primary, secondary, "light", { contrast: "gentle" });
      const alto = derivePalette(primary, secondary, "light", { contrast: "high" });
      assert.ok(
        contrast(alto["on-surface"], alto.surface) >
          contrast(suave["on-surface"], suave.surface),
        "high debería contrastar más que gentle",
      );
    }
  });
});

describe("derivePalette · estructura", () => {
  it("emite el conjunto completo de tokens", () => {
    const p = derivePalette("#0e7c86", "#f4a261", "light");
    const esperados = [
      "surface", "surface-raised", "surface-sunken", "surface-inverse",
      "on-surface", "on-surface-strong", "on-surface-muted", "on-inverse",
      "brand", "brand-hover", "brand-subtle", "brand-ink", "on-brand",
      "accent", "accent-hover", "accent-subtle", "accent-ink", "on-accent",
      "line", "line-strong", "ring", "shadow",
      "success", "warning", "danger", "info",
    ];
    for (const token of esperados) {
      assert.ok(token in p, `falta el token ${token}`);
      assert.match(p[token], /^#[0-9a-f]{6}$/, `${token} no es un hex válido: ${p[token]}`);
    }
  });

  it("invierte las superficies entre modos", () => {
    const claro = derivePalette("#2f4858", "#c9723f", "light");
    const oscuro = derivePalette("#2f4858", "#c9723f", "dark");
    assert.ok(hexToOklch(claro.surface).L > 0.9, "la superficie clara debe ser clara");
    assert.ok(hexToOklch(oscuro.surface).L < 0.3, "la superficie oscura debe ser oscura");
  });

  it("mantiene el fondo oscuro dentro del rango de los productos reales", () => {
    // Ni negro absoluto ni gris lavado: entre #0d1117 (GitHub) y #1e293b.
    for (const [nombre, primary, secondary] of BRANDS) {
      const L = hexToOklch(derivePalette(primary, secondary, "dark").surface).L;
      assert.ok(L > 0.1 && L < 0.3, `${nombre}: fondo oscuro con L=${L.toFixed(3)}`);
    }
  });

  it("distingue la superficie elevada de la base, sin pasarse", () => {
    for (const mode of MODES) {
      const p = derivePalette("#0e7c86", "#f4a261", mode);
      const delta = Math.abs(hexToOklch(p["surface-raised"]).L - hexToOklch(p.surface).L);
      assert.ok(delta > 0.01, `en ${mode} no se distinguen`);
      assert.ok(delta < 0.12, `en ${mode} el salto es demasiado brusco`);
    }
  });

  it("tiñe los neutros con el tono de la marca", () => {
    // Un gris puro da el aspecto de plantilla; el tinte es lo que hace que
    // fondos y bordes pertenezcan a la misma familia que el logo.
    const p = derivePalette("#0e7c86", null, "light");
    const marca = hexToOklch("#0e7c86");
    const borde = hexToOklch(p.line);
    assert.ok(borde.C > 0, "el borde no debería ser gris puro");
    assert.ok(Math.abs(borde.h - marca.h) < 10, "el borde debería compartir el tono");
  });

  it("permite grises puros cuando se pide", () => {
    const p = derivePalette("#0e7c86", null, "light", { tintStrength: 0 });
    assert.ok(hexToOklch(p.surface).C < 0.002);
    assert.ok(hexToOklch(p.line).C < 0.002);
  });

  it("usa el primario como acento si no hay secundario", () => {
    const p = derivePalette("#a84d1c", null, "light");
    assert.equal(p.accent, p.brand);
  });

  it("respeta el color de marca en modo claro", () => {
    // La marca es del cliente: en claro debe salir tal cual la entregó.
    for (const [, primary] of BRANDS) {
      assert.equal(derivePalette(primary, null, "light").brand, primary);
    }
  });

  it("aclara y desatura la marca en oscuro", () => {
    // Un saturado puro sobre fondo negro vibra y cansa la vista.
    const marca = "#1d3557";
    const oscuro = hexToOklch(derivePalette(marca, null, "dark").brand);
    const origen = hexToOklch(marca);
    assert.ok(oscuro.L > origen.L, "debería aclararse");
    assert.ok(oscuro.C <= origen.C, "no debería saturarse más");
  });

  it("mueve el hover en la dirección correcta según el modo", () => {
    const claro = derivePalette("#0e7c86", null, "light");
    const oscuro = derivePalette("#0e7c86", null, "dark");
    assert.ok(hexToOklch(claro["brand-hover"]).L < hexToOklch(claro.brand).L, "en claro oscurece");
    assert.ok(hexToOklch(oscuro["brand-hover"]).L > hexToOklch(oscuro.brand).L, "en oscuro aclara");
  });

  it("es determinista", () => {
    // El generador corre en cada build: dos ejecuciones deben dar lo mismo o
    // el CSS cambiaría de hash sin que nadie haya tocado nada.
    const a = derivePalette("#0e7c86", "#f4a261", "light");
    const b = derivePalette("#0e7c86", "#f4a261", "light");
    assert.deepEqual(a, b);
  });
});

describe("deriveShape", () => {
  it("pone toda la escala a cero con radius sharp", () => {
    // Una marca sin esquinas redondeadas no las tiene en ningún tamaño.
    const { radius } = deriveShape({ radius: "sharp" }, {});
    for (const [token, valor] of Object.entries(radius)) {
      assert.equal(valor, "0px", `${token} debería ser 0`);
    }
  });

  it("escala los radios de forma creciente", () => {
    const { radius } = deriveShape({ radius: "rounded" }, {});
    const px = (v) => parseInt(v, 10);
    assert.ok(px(radius["--radius-xs"]) < px(radius["--radius-sm"]));
    assert.ok(px(radius["--radius-sm"]) < px(radius["--radius-md"]));
    assert.ok(px(radius["--radius-md"]) < px(radius["--radius-lg"]));
    assert.ok(px(radius["--radius-lg"]) < px(radius["--radius-xl"]));
  });

  it("aumenta el aire con la densidad", () => {
    const rem = (s) => parseFloat(s.spacing["--space-section"]);
    assert.ok(rem(deriveShape({ density: "compact" }, {})) < rem(deriveShape({ density: "comfortable" }, {})));
    assert.ok(rem(deriveShape({ density: "comfortable" }, {})) < rem(deriveShape({ density: "airy" }, {})));
  });

  it("desactiva las sombras por completo con elevation flat", () => {
    const { elevation } = deriveShape({ elevation: "flat" }, {});
    for (const token of ["--shadow-sm", "--shadow-md", "--shadow-lg"]) {
      assert.equal(elevation[token], "none");
    }
  });

  it("anula las duraciones con motion none", () => {
    const { motion } = deriveShape({}, { intensity: "none", duration: 200 });
    assert.equal(motion["--duration-base"], "0ms");
    assert.equal(motion["--duration-fast"], "0ms");
  });

  it("ordena las duraciones de rápida a lenta", () => {
    const { motion } = deriveShape({}, { intensity: "subtle", duration: 200 });
    const ms = (v) => parseInt(v, 10);
    assert.ok(ms(motion["--duration-fast"]) < ms(motion["--duration-base"]));
    assert.ok(ms(motion["--duration-base"]) < ms(motion["--duration-slow"]));
  });

  it("aplica valores por defecto sensatos sin configuración", () => {
    const s = deriveShape({}, {});
    assert.equal(s.layout["--container-max"], "1320px");
    assert.equal(s.layout["--border-width"], "1px");
    assert.ok(s.elevation["--shadow-md"].includes("color-mix"));
  });
});

describe("deriveTypeScale", () => {
  it("ordena los titulares de mayor a menor", () => {
    const t = deriveTypeScale({ base: 16, ratio: 1.2 });
    const rem = (k) => parseFloat(t[k]);
    for (let n = 1; n < 6; n++) {
      assert.ok(rem(`--text-h${n}`) > rem(`--text-h${n + 1}`), `h${n} debería superar a h${n + 1}`);
    }
  });

  it("comprime la escala en móvil", () => {
    const t = deriveTypeScale({ base: 16, ratio: 1.2 });
    for (let n = 1; n <= 6; n++) {
      assert.ok(
        parseFloat(t[`--text-h${n}-sm`]) < parseFloat(t[`--text-h${n}`]),
        `h${n} no se reduce en móvil`,
      );
    }
  });

  it("separa más los titulares con un ratio de display mayor", () => {
    const normal = deriveTypeScale({ base: 16, ratio: 1.2 });
    const display = deriveTypeScale({ base: 16, ratio: 1.2, display_ratio: 1.4 });
    assert.ok(parseFloat(display["--text-h1"]) > parseFloat(normal["--text-h1"]));
    // h6 vive en la interfaz y no debería moverse por el ratio de display.
    assert.equal(display["--text-h6"], normal["--text-h6"]);
  });

  it("respeta el tamaño base", () => {
    assert.equal(deriveTypeScale({ base: 18 })["--text-base"], "18px");
  });
});

describe("auditPalette", () => {
  it("no informa de nada cuando la paleta es correcta", () => {
    assert.equal(auditPalette(derivePalette("#2f4858", "#c9723f", "light"), "light").length, 0);
  });

  it("detecta una superficie forzada a un valor ilegible", () => {
    // Es el caso de `colors.overrides`: si el cliente rompe el contraste a
    // mano, tiene que aparecer en el informe.
    const rota = { ...derivePalette("#2f4858", "#c9723f", "light"), "on-surface": "#f8f8f8" };
    const fallos = auditPalette(rota, "light");
    assert.ok(fallos.length > 0, "debería detectar el texto ilegible");
    assert.ok(fallos.some((f) => f.pair.startsWith("on-surface /")));
  });
});
