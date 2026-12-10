/**
 * Pruebas del motor de color.
 *
 * Una regresión aquí no rompe el build: solo empeora el contraste o desvía un
 * tono, y el sitio se publica igual. Por eso conviene fijar el comportamiento
 * con pruebas en vez de confiar en que se vea a ojo.
 *
 *   node --test scripts/brand/
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  contrast,
  ensureContrast,
  hexToOklch,
  hexToRgb,
  mix,
  oklchToHex,
  readableOn,
  rgbToHex,
  withL,
  oklchCss,
  parseOklchCss,
} from "./color.js";

/** Los redondeos de ida y vuelta no son exactos; un canal de diferencia es ruido. */
function assertCloseHex(actual, expected, tolerance = 2, message) {
  const a = hexToRgb(actual);
  const b = hexToRgb(expected);
  for (const channel of ["r", "g", "b"]) {
    const delta = Math.abs(a[channel] - b[channel]) * 255;
    assert.ok(
      delta <= tolerance,
      `${message ?? ""} canal ${channel}: ${actual} vs ${expected} (Δ${delta.toFixed(1)})`,
    );
  }
}

describe("parseo de hex", () => {
  it("acepta seis dígitos, con y sin almohadilla", () => {
    assert.deepEqual(hexToRgb("#ffffff"), { r: 1, g: 1, b: 1 });
    assert.deepEqual(hexToRgb("000000"), { r: 0, g: 0, b: 0 });
  });

  it("expande la forma corta de tres dígitos", () => {
    assert.deepEqual(hexToRgb("#fff"), hexToRgb("#ffffff"));
    assert.deepEqual(hexToRgb("#f00"), hexToRgb("#ff0000"));
  });

  it("ignora espacios alrededor", () => {
    assert.deepEqual(hexToRgb("  #0e7c86  "), hexToRgb("#0e7c86"));
  });

  it("rechaza lo que no es un color con un mensaje útil", () => {
    // El brief lo rellena una persona: el error tiene que decir qué se esperaba.
    for (const bad of ["azul", "#12345", "#gggggg", "", "#1234567"]) {
      assert.throws(() => hexToRgb(bad), /Color no válido/, `debería fallar con ${bad}`);
    }
  });

  it("redondea al entero más cercano al volver a hex", () => {
    assert.equal(rgbToHex({ r: 1, g: 0, b: 0 }), "#ff0000");
    assert.equal(rgbToHex({ r: 0.5, g: 0.5, b: 0.5 }), "#808080");
  });

  it("recorta los valores fuera del rango en vez de desbordar", () => {
    assert.equal(rgbToHex({ r: 2, g: -1, b: 0.5 }), "#ff0080");
  });
});

describe("conversión OKLCH", () => {
  it("conserva el color en el viaje de ida y vuelta", () => {
    for (const hex of ["#0e7c86", "#f4a261", "#2f4858", "#ff0000", "#00ff88", "#ffd700"]) {
      assertCloseHex(oklchToHex(hexToOklch(hex)), hex, 2, hex);
    }
  });

  it("mantiene negro y blanco exactos", () => {
    assert.equal(oklchToHex(hexToOklch("#000000")), "#000000");
    assert.equal(oklchToHex(hexToOklch("#ffffff")), "#ffffff");
  });

  it("da croma cero a los grises, sin ruido de tono", () => {
    // Con croma casi nulo el ángulo es ruido numérico y produciría tintes
    // aleatorios en los neutros derivados.
    for (const gris of ["#808080", "#333333", "#eeeeee"]) {
      const { C, h } = hexToOklch(gris);
      assert.ok(C < 0.002, `${gris} debería ser acromático, C=${C}`);
      assert.equal(h, 0);
    }
  });

  it("ordena la luminosidad igual que la percepción", () => {
    const l = (hex) => hexToOklch(hex).L;
    assert.ok(l("#000000") < l("#333333"));
    assert.ok(l("#333333") < l("#808080"));
    assert.ok(l("#808080") < l("#cccccc"));
    assert.ok(l("#cccccc") < l("#ffffff"));
  });

  it("reduce el croma en lugar de virar el tono al salir de gama", () => {
    // Es lo que preserva la identidad de la marca: preferimos un turquesa algo
    // menos saturado a uno que se vuelve otro color al recortarse por canal.
    const fuera = { L: 0.6, C: 0.4, h: 150 };
    const resultado = hexToOklch(oklchToHex(fuera));
    assert.ok(resultado.C < fuera.C, "el croma debería bajar");
    assert.ok(Math.abs(resultado.h - fuera.h) < 3, `el tono se desvió a ${resultado.h}`);
    assert.ok(Math.abs(resultado.L - fuera.L) < 0.03, "la luminosidad debería mantenerse");
  });

  it("nunca devuelve un hex inválido, ni con entradas absurdas", () => {
    for (const entrada of [
      { L: -1, C: 0.5, h: 999 },
      { L: 2, C: -0.3, h: -45 },
      { L: 0.5, C: 10, h: 180 },
    ]) {
      assert.match(oklchToHex(entrada), /^#[0-9a-f]{6}$/, JSON.stringify(entrada));
    }
  });
});

describe("contraste WCAG", () => {
  it("reproduce los valores de referencia", () => {
    assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
    assert.equal(contrast("#ffffff", "#ffffff"), 1);
  });

  it("es simétrico", () => {
    assert.equal(contrast("#0e7c86", "#ffffff"), contrast("#ffffff", "#0e7c86"));
  });

  it("coincide con valores conocidos de referencia", () => {
    // #767676 sobre blanco es el gris límite de AA para texto normal.
    assert.ok(Math.abs(contrast("#767676", "#ffffff") - 4.54) < 0.05);
  });
});

describe("ensureContrast", () => {
  it("no toca lo que ya cumple", () => {
    const negro = ensureContrast("#000000", "#ffffff", 4.5);
    assert.equal(negro, "#000000");
  });

  it("oscurece sobre fondo claro hasta alcanzar el objetivo", () => {
    const ajustado = ensureContrast("#cccccc", "#ffffff", 4.5);
    assert.ok(contrast(ajustado, "#ffffff") >= 4.5);
    assert.ok(hexToOklch(ajustado).L < hexToOklch("#cccccc").L);
  });

  it("aclara sobre fondo oscuro hasta alcanzar el objetivo", () => {
    const ajustado = ensureContrast("#333333", "#111111", 4.5);
    assert.ok(contrast(ajustado, "#111111") >= 4.5);
    assert.ok(hexToOklch(ajustado).L > hexToOklch("#333333").L);
  });

  it("conserva el tono al ajustar", () => {
    const origen = "#0e7c86";
    const ajustado = ensureContrast(origen, "#f5fafb", 7);
    const dh = Math.abs(hexToOklch(ajustado).h - hexToOklch(origen).h);
    assert.ok(dh < 5, `el tono se desvió ${dh.toFixed(1)}°`);
  });

  it("devuelve el mejor valor posible en lugar de fallar cuando el objetivo es inalcanzable", () => {
    // 21:1 sobre gris medio no existe. Un cliente no debe quedarse sin build
    // por pedir un contraste imposible; debe quedarse con el mejor disponible.
    const resultado = ensureContrast("#808080", "#808080", 21);
    assert.match(resultado, /^#[0-9a-f]{6}$/);
    assert.ok(contrast(resultado, "#808080") > 1);
  });

  it("alcanza el objetivo desde cualquier tono de partida", () => {
    const fondos = ["#ffffff", "#000000", "#f5fafb", "#0d1415"];
    const marcas = ["#0e7c86", "#ffd700", "#00ff88", "#ff0000", "#1d3557"];

    for (const bg of fondos) {
      for (const fg of marcas) {
        const ajustado = ensureContrast(fg, bg, 4.5);
        assert.ok(
          contrast(ajustado, bg) >= 4.4,
          `${fg} sobre ${bg} quedó en ${contrast(ajustado, bg).toFixed(2)}`,
        );
      }
    }
  });
});

describe("readableOn", () => {
  it("elige blanco sobre fondos oscuros y negro sobre claros", () => {
    assert.equal(readableOn("#000000"), "#ffffff");
    assert.equal(readableOn("#ffffff"), "#000000");
    assert.equal(readableOn("#2f4858"), "#ffffff");
    assert.equal(readableOn("#ffd700"), "#000000");
  });

  it("siempre devuelve la opción de mayor contraste", () => {
    for (const bg of ["#0e7c86", "#f4a261", "#808080", "#c9723f", "#00ff88"]) {
      const elegido = readableOn(bg);
      const otro = elegido === "#ffffff" ? "#000000" : "#ffffff";
      assert.ok(
        contrast(elegido, bg) >= contrast(otro, bg),
        `sobre ${bg} eligió ${elegido} teniendo mejor opción`,
      );
    }
  });
});

describe("utilidades de escala", () => {
  it("withL fija la luminosidad conservando tono y croma", () => {
    const resultado = withL("#0e7c86", 0.8);
    const origen = hexToOklch("#0e7c86");
    const nuevo = hexToOklch(resultado);
    assert.ok(Math.abs(nuevo.L - 0.8) < 0.02);
    assert.ok(Math.abs(nuevo.h - origen.h) < 3);
  });

  it("mix interpola de forma perceptual y respeta los extremos", () => {
    assert.equal(mix("#000000", "#ffffff", 0), "#000000");
    assert.equal(mix("#000000", "#ffffff", 1), "#ffffff");

    const medio = hexToOklch(mix("#000000", "#ffffff", 0.5));
    // En OKLab el punto medio cae cerca de 0,5 de luminosidad percibida, no en
    // el #808080 que daría una interpolación ingenua en sRGB.
    assert.ok(medio.L > 0.45 && medio.L < 0.55, `L=${medio.L}`);
  });
});

describe("oklchCss", () => {
  it("escribe oklch() y vuelve al mismo hex", () => {
    for (const hex of ["#0e7c86", "#2f4858", "#c9723f", "#ffffff", "#000000", "#ff0000", "#777777"]) {
      const css = oklchCss(hex);
      assert.match(css, /^oklch\([\d.]+% [\d.]+ [\d.]+\)$/);
      assertCloseHex(oklchToHex(parseOklchCss(css)), hex, 1, `${hex} → ${css}`);
    }
  });

  it("los grises no arrastran un tono de ruido", () => {
    assert.match(oklchCss("#808080"), / 0\)$/);
  });
});
