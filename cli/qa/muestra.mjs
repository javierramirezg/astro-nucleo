// @ts-check
/**
 * Partes puras de `nucleo qa`: URLs del sitemap, muestra para Lighthouse, evaluación de
 * las puntuaciones y lectura de opciones.
 */
import fs from "node:fs";
import path from "node:path";

/**
 * Rutas ("/blog/x/") de todas las URLs del sitemap de dist/.
 * @param {string} dist
 */
export function rutasSitemap(dist) {
  const indice = path.join(dist, "sitemap-index.xml");
  /** @type {string[]} */
  let archivos = [];
  if (fs.existsSync(indice)) {
    archivos = [...fs.readFileSync(indice, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => path.join(dist, new URL(m[1] ?? "").pathname));
  } else archivos = fs.readdirSync(dist).filter((f) => /^sitemap.*\.xml$/.test(f)).map((f) => path.join(dist, f));
  /** @type {string[]} */
  const rutas = [];
  for (const f of archivos) {
    if (!fs.existsSync(f)) continue;
    for (const m of fs.readFileSync(f, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)) rutas.push(new URL((m[1] ?? "").trim()).pathname);
  }
  return [...new Set(rutas)];
}

/**
 * Muestra para Lighthouse: la portada, una página de cada tipo de ruta, el blog y el contacto.
 * Solo del idioma por defecto (sin prefijo). «Tipo de ruta»: las fichas de una colección
 * (`/servicios/x/`, `/blog/x/`) son un tipo cada una; las páginas sueltas (`/sobre-nosotros/`), otro.
 * @param {string[]} rutas
 * @param {{ prefijosIdioma?: string[], max?: number }} [opciones]
 */
export function muestraLighthouse(rutas, { prefijosIdioma = [], max = 8 } = {}) {
  const otros = new Set(prefijosIdioma);
  const propias = rutas.filter((r) => !otros.has(r.split("/")[1] ?? "")).sort();
  /** @type {string[]} */
  const muestra = [];
  const anadir = (/** @type {string | undefined} */ r) => r && !muestra.includes(r) && muestra.push(r);

  anadir(propias.find((r) => r === "/"));
  anadir(propias.find((r) => /^\/blog\/$/.test(r)) ?? propias.find((r) => /^\/(noticias|articulos|news)\/$/.test(r)));
  anadir(propias.find((r) => /^\/(contacto|contact|contactar)\/$/.test(r)) ?? propias.find((r) => /contact/.test(r)));

  /** @type {Map<string, string>} */
  const porTipo = new Map();
  for (const r of propias) {
    const seg = r.split("/").filter(Boolean);
    if (!seg.length) continue;
    const tipo = seg.length === 1 ? "pagina" : `/${seg.slice(0, -1).join("/")}/*`;
    // Las páginas de paginación (/blog/2/) no son un tipo propio.
    if (/^\d+$/.test(seg.at(-1) ?? "")) continue;
    if (!porTipo.has(tipo)) porTipo.set(tipo, r);
  }
  for (const r of porTipo.values()) anadir(r);
  return muestra.slice(0, max);
}

export const CATEGORIAS = /** @type {const} */ (["performance", "accessibility", "best-practices", "seo"]);
export const NOMBRE_CATEGORIA = { performance: "rendimiento", accessibility: "accesibilidad", "best-practices": "buenas prácticas", seo: "SEO" };

/** @param {number[]} v */
export function mediana(v) {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? (o[m] ?? 0) : ((o[m - 1] ?? 0) + (o[m] ?? 0)) / 2;
}

/**
 * @typedef {object} Ejecucion Una ejecución de Lighthouse resumida.
 * @property {string} url
 * @property {Record<string, number | null>} puntuaciones categoría → 0..1
 * @property {Record<string, string[]>} [fallos] categoría → auditorías por debajo de 1
 */

/**
 * Aplica los umbrales a la mediana de las ejecuciones de cada URL:
 *  - accesibilidad, buenas prácticas y SEO por debajo de 1 → error;
 *  - rendimiento por debajo de `umbralRendimiento` (0,95) → error; por debajo de 1 → aviso.
 * @param {Ejecucion[]} ejecuciones
 * @param {string} dispositivo "móvil" o "escritorio"
 * @param {{ umbralRendimiento?: number, ruta?: (url: string) => string }} [opciones]
 */
export function evaluarLighthouse(ejecuciones, dispositivo, { umbralRendimiento = 0.95, ruta = (u) => u } = {}) {
  /** @type {string[]} */
  const errores = [];
  /** @type {string[]} */
  const avisos = [];
  /** @type {Record<string, Record<string, number>>} */
  const tabla = {};
  /** @type {Map<string, Ejecucion[]>} */
  const porUrl = new Map();
  for (const e of ejecuciones) porUrl.set(e.url, [...(porUrl.get(e.url) ?? []), e]);

  for (const [url, lista] of porUrl) {
    const r = ruta(url);
    tabla[r] = {};
    for (const cat of CATEGORIAS) {
      const valores = lista.map((e) => e.puntuaciones[cat]).filter((v) => typeof v === "number");
      const nombre = NOMBRE_CATEGORIA[cat];
      if (!valores.length) {
        errores.push(`${dispositivo} ${r}: Lighthouse no dio puntuación de ${nombre}`);
        continue;
      }
      const m = mediana(/** @type {number[]} */ (valores));
      tabla[r][cat] = Math.round(m * 100);
      if (m >= 1) continue;
      const fallos = [...new Set(lista.flatMap((e) => e.fallos?.[cat] ?? []))].slice(0, 6);
      const detalle = `${nombre} ${Math.round(m * 100)}${fallos.length ? ` (${fallos.join("; ")})` : ""}`;
      if (cat === "performance" && m >= umbralRendimiento) avisos.push(`${dispositivo} ${r}: ${detalle}`);
      else errores.push(`${dispositivo} ${r}: ${detalle}`);
    }
  }
  return { errores, avisos, tabla };
}

export const PASOS = /** @type {const} */ (["check", "build", "verificar", "jsonld", "enlaces", "axe", "lighthouse", "redirecciones"]);
/** @typedef {typeof PASOS[number]} Paso */

/**
 * @typedef {object} Opciones
 * @property {boolean} rapido      sin Lighthouse ni axe en escritorio
 * @property {Paso[]} pasos        pasos que se ejecutan
 * @property {number} maxUrls      límite de URLs del sitemap para axe
 * @property {number} ejecuciones  ejecuciones de Lighthouse por URL
 * @property {boolean} externos    comprobar también los enlaces externos (avisos)
 */

/**
 * @param {string[]} args
 * @returns {Opciones}
 */
export function leerOpciones(args) {
  /** @param {string} nombre */
  const valor = (nombre) => {
    const i = args.findIndex((a) => a === nombre || a.startsWith(`${nombre}=`));
    if (i < 0) return undefined;
    const a = args[i] ?? "";
    return a.includes("=") ? a.slice(a.indexOf("=") + 1) : args[i + 1];
  };
  const rapido = args.includes("--rapido");
  const solo = valor("--solo");
  /** @type {Paso[]} */
  let pasos = [...PASOS];
  if (solo) {
    const pedidos = solo.split(",").map((s) => s.trim()).filter(Boolean);
    const malos = pedidos.filter((p) => !(/** @type {readonly string[]} */ (PASOS).includes(p)));
    if (malos.length) throw new Error(`--solo: paso desconocido «${malos.join(", ")}». Pasos: ${PASOS.join(", ")}.`);
    pasos = PASOS.filter((p) => pedidos.includes(p));
  } else if (rapido) pasos = pasos.filter((p) => p !== "lighthouse");
  const maxUrls = Number(valor("--max-urls") ?? 60);
  const ejecuciones = Number(valor("--ejecuciones") ?? 3);
  if (!Number.isInteger(maxUrls) || maxUrls < 1) throw new Error("--max-urls tiene que ser un entero positivo.");
  if (!Number.isInteger(ejecuciones) || ejecuciones < 1) throw new Error("--ejecuciones tiene que ser un entero positivo.");
  return { rapido, pasos, maxUrls, ejecuciones, externos: !args.includes("--sin-externos") };
}
