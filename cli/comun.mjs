// @ts-check
/** Utilidades compartidas por los comandos del CLI `nucleo`. */
import fs from "node:fs";
import path from "node:path";
import { parsearBrief } from "../src/brief/schema.mjs";

export const RUTA_BRIEF = "brand/brief.json";

/**
 * Termina con un mensaje de error legible.
 * @param {string} titulo
 * @param {string[]} [lineas]
 * @returns {never}
 */
export function fallar(titulo, lineas = []) {
  console.error(`\n  ✖  ${titulo}\n`);
  for (const l of lineas) console.error(`     ${l}`);
  if (lineas.length) console.error("");
  process.exit(1);
}

/**
 * Lee y valida brand/brief.json de la web.
 * @param {string} raiz Carpeta de la web.
 */
export function leerBrief(raiz) {
  const ruta = path.join(raiz, RUTA_BRIEF);
  if (!fs.existsSync(ruta)) fallar(`No existe ${RUTA_BRIEF} en ${raiz}.`, ["Copia brief.example.json del núcleo y rellénalo."]);
  /** @type {unknown} */
  let datos;
  try {
    datos = JSON.parse(fs.readFileSync(ruta, "utf8"));
  } catch (e) {
    fallar(`${RUTA_BRIEF} no es JSON válido: ${e instanceof Error ? e.message : e}`);
  }
  try {
    return parsearBrief(datos, RUTA_BRIEF);
  } catch (e) {
    const [titulo, ...resto] = String(e instanceof Error ? e.message : e).split("\n");
    fallar(titulo, resto);
  }
}

/**
 * Lee un archivo relativo a la web; null si no existe.
 * @param {string} raiz
 * @param {string} rel
 */
export function leerArchivo(raiz, rel) {
  const p = path.join(raiz, rel);
  return fs.existsSync(p) ? fs.readFileSync(p) : null;
}
