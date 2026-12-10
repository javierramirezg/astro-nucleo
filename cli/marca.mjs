/**
 * `nucleo marca [--check]`
 *
 * Genera desde brand/brief.json: src/styles/marca.css, favicon.svg/.ico,
 * apple-touch-icon, iconos 192/512, og.jpg y site.webmanifest.
 *
 * Con --check no escribe nada: falla si algún archivo generado no existe o
 * está desfasado respecto al brief (para CI y para `pnpm qa`).
 */
import fs from "node:fs";
import path from "node:path";
import { generarMarca, informeContraste, SALIDAS } from "../marca/generar.js";
import { leerArchivo, leerBrief } from "./comun.mjs";

/**
 * @param {string} raiz
 * @param {string[]} args
 */
export async function main(raiz, args) {
  const brief = leerBrief(raiz);
  const check = args.includes("--check");
  const r = await generarMarca(brief, (rel) => leerArchivo(raiz, rel));

  if (check) {
    const desfasados = [];
    for (const [rel, contenido] of Object.entries(r.textos)) {
      const actual = leerArchivo(raiz, rel);
      if (!actual || actual.toString("utf8") !== contenido) desfasados.push(rel);
    }
    // Las imágenes no se comparan byte a byte (cambian entre sistemas): basta con
    // que existan, porque la huella de marca.css ya garantiza que el brief no cambió.
    for (const rel of [SALIDAS.ico, SALIDAS.apple, SALIDAS.icon192, SALIDAS.icon512, SALIDAS.og])
      if (!fs.existsSync(path.join(raiz, rel))) desfasados.push(rel);

    if (desfasados.length) {
      console.error("\n  ✖  La marca generada no está al día con brand/brief.json:\n");
      for (const d of desfasados) console.error(`     · ${d}`);
      console.error("\n     Ejecuta `nucleo marca` y sube los cambios.\n");
      return 1;
    }
    console.log(`\n  ✓  Marca al día (huella ${r.huella}).\n`);
    return 0;
  }

  const binarios = await r.binarios();
  const escritos = { ...r.textos, ...binarios };
  for (const [rel, contenido] of Object.entries(escritos)) {
    const p = path.join(raiz, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, contenido);
  }

  console.log(`\n  ${brief.business.name} · marca ${brief.brand.colors.primary}${brief.brand.colors.secondary ? ` / ${brief.brand.colors.secondary}` : ""}`);
  console.log(`  ${"─".repeat(52)}`);
  const badge = (/** @type {number} */ x) => (x >= 7 ? "AAA" : x >= 4.5 ? "AA " : "✖  ");
  for (const c of informeContraste(r.paletas))
    console.log(`  ${c.label.padEnd(22)}claro ${c.claro.toFixed(1).padStart(4)} ${badge(c.claro)}   oscuro ${c.oscuro.toFixed(1).padStart(4)} ${badge(c.oscuro)}`);
  console.log("");
  for (const a of r.avisos) console.log(`  ⚠  ${a}`);
  console.log(`\n  ✓  ${Object.keys(escritos).length} archivos generados desde brand/brief.json (huella ${r.huella}).\n`);
  return 0;
}
