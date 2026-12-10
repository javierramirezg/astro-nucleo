/**
 * Fuentes de la marca para la imagen Open Graph.
 *
 * sharp (librsvg) solo dibuja `<text>` con fuentes instaladas en el sistema, y
 * en macOS ni siquiera mira fontconfig: con Newsreader o Public Sans sin
 * instalar, la tarjeta salía con Georgia o Helvetica. Para que el resultado sea
 * el mismo en cualquier máquina, el texto se convierte en trazos (`<path>`) con
 * el archivo de fuente real, que se obtiene así:
 *
 *   1. caché local: ~/.cache/miwebpymes-nucleo-fuentes/<id>-<peso>-normal-latin.ttf
 *   2. si no está, Fontsource (api.fontsource.org → TTF del CDN de jsDelivr),
 *      que publica las de Google Fonts y muchas más, y se guarda en la caché.
 *
 * Si nada de eso funciona (sin red, fuente de Fontshare…) se devuelve null y la
 * tarjeta cae a `<text>` con la cascada de sustitutas, como antes.
 * Nada se instala en el sistema.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const API = "https://api.fontsource.org/v1/fonts";
const TIEMPO_MAX_MS = 10_000;

/** Carpeta de caché (compartida entre webs; fuera de los repos). */
export function carpetaCache() {
  if (process.env.NUCLEO_FUENTES_DIR) return process.env.NUCLEO_FUENTES_DIR;
  const base = process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
  return path.join(base, "miwebpymes-nucleo-fuentes");
}

/** "Public Sans" → "public-sans" (identificador de Fontsource). */
export function idFontsource(familia) {
  return String(familia)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** El peso disponible más cercano al pedido; a igual distancia, el más grueso. */
export function pesoMasCercano(disponibles, pedido) {
  const pesos = disponibles.map(Number).filter((n) => Number.isFinite(n));
  if (!pesos.length) return pedido;
  return pesos.reduce((mejor, p) => {
    const d = Math.abs(p - pedido), dm = Math.abs(mejor - pedido);
    return d < dm || (d === dm && p > mejor) ? p : mejor;
  });
}

/** @param {string} url */
async function descargar(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(TIEMPO_MAX_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status} en ${url}`);
  return r;
}

/**
 * Devuelve el TTF (Buffer) de una familia y peso, o lanza con el motivo.
 * @param {string} familia
 * @param {number} peso
 */
export async function archivoFuente(familia, peso) {
  const id = idFontsource(familia);
  const dir = carpetaCache();

  // Primero la caché: sin red si ya se bajó.
  const enCache = path.join(dir, `${id}-${peso}-normal-latin.ttf`);
  if (fs.existsSync(enCache)) return fs.readFileSync(enCache);

  const meta = await (await descargar(`${API}/${encodeURIComponent(id)}`)).json();
  const elegido = pesoMasCercano(meta.weights ?? [], peso);
  const destino = path.join(dir, `${id}-${elegido}-normal-latin.ttf`);
  if (fs.existsSync(destino)) return fs.readFileSync(destino);

  const url = meta.variants?.[elegido]?.normal?.latin?.url?.ttf;
  if (!url) throw new Error(`Fontsource no tiene ${familia} ${elegido} en TTF latino`);
  const buffer = Buffer.from(await (await descargar(url)).arrayBuffer());

  fs.mkdirSync(dir, { recursive: true });
  // Si el peso pedido no existe, se guarda también con su nombre para no volver a preguntar.
  fs.writeFileSync(destino, buffer);
  if (elegido !== peso) fs.writeFileSync(path.join(dir, `${id}-${peso}-normal-latin.ttf`), buffer);
  return buffer;
}

/**
 * Carga una fuente lista para opentype.js, o null con el motivo.
 * @param {string} familia
 * @param {number} peso
 * @returns {Promise<{fuente: any, motivo?: undefined} | {fuente: null, motivo: string}>}
 */
export async function cargarFuente(familia, peso) {
  try {
    const { default: opentype } = await import("opentype.js");
    const buffer = await archivoFuente(familia, peso);
    const ab = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
    return { fuente: opentype.parse(ab) };
  } catch (e) {
    return { fuente: null, motivo: e instanceof Error ? e.message : String(e) };
  }
}
