// @ts-check
/**
 * `nucleo verificar [--strict]`: revisión del HTML de dist/ tras el build.
 *
 * Comprueba lo que una web replicada veinte veces acaba rompiendo sin que nadie
 * se entere:
 *  - enlaces internos rotos, recursos e imágenes que faltan, <img> sin alt;
 *  - marcadores sin sustituir ({{ … }});
 *  - <title> presente, único y de menos de 60 caracteres;
 *  - meta description presente, única y de menos de 155 caracteres;
 *  - canonical, JSON-LD y un solo h1;
 *  - hreflang recíproco (si A apunta a B, B apunta a A) y con autorreferencia;
 *  - ninguna página con noindex en producción (salvo la 404 y seo.noindex_permitido),
 *    y robots.txt sin bloquear el sitio;
 *  - vercel.json al día con el núcleo (si la web lo usa).
 *
 * Sin --strict informa y sale con 0; con --strict sale con 1 si hay errores (CI).
 */
import fs from "node:fs";
import path from "node:path";
import { leerBrief } from "./comun.mjs";
import { vercelEsperado } from "./vercel.mjs";

/** @typedef {import("../src/brief/schema.mjs").Brief} Brief */

export const MAX_TITLE = 60; // estrictamente menos
export const MAX_DESCRIPTION = 155; // estrictamente menos

/** @param {string} s */
const decodificar = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/**
 * Todos los .html del build.
 * @param {string} dir
 * @param {string[]} [acc]
 */
function htmlFiles(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) htmlFiles(full, acc);
    else if (entry.name.endsWith(".html")) acc.push(full);
  }
  return acc;
}

/**
 * "/servicios/" → existe dist/servicios/index.html (o el archivo tal cual).
 * @param {string} dist
 * @param {string} ruta
 */
export function existeRuta(dist, ruta) {
  const limpia = decodeURI(ruta.split(/[?#]/)[0] ?? "/");
  if (limpia === "/") return fs.existsSync(path.join(dist, "index.html"));
  return (
    fs.existsSync(path.join(dist, limpia, "index.html")) ||
    fs.existsSync(path.join(dist, `${limpia.replace(/\/$/, "")}.html`)) ||
    (fs.existsSync(path.join(dist, limpia)) && fs.statSync(path.join(dist, limpia)).isFile())
  );
}

/**
 * @typedef {object} Pagina
 * @property {string} ruta        "/blog/post/"
 * @property {string} url         URL absoluta en producción
 * @property {string} lang        atributo lang del <html>
 * @property {string | null} title
 * @property {string | null} description
 * @property {boolean} noindex
 * @property {string | null} canonical
 * @property {Map<string, string>} alternates hreflang → URL
 */

/**
 * Revisa una carpeta dist/.
 * @param {string} dist
 * @param {Brief} brief
 * @returns {{ errores: string[], avisos: string[], paginas: Pagina[] }}
 */
export function verificarDist(dist, brief) {
  /** @type {string[]} */
  const errores = [];
  /** @type {string[]} */
  const avisos = [];
  const dominio = brief.business.domain;
  const produccion = brief.seo.index;
  const permitidas = new Set(brief.seo.noindex_permitido);
  /** @type {Map<string, number>} */
  const rotos = new Map();
  /** @type {Pagina[]} */
  const paginas = [];

  for (const file of htmlFiles(dist)) {
    const rel = path.relative(dist, file).split(path.sep).join("/");
    const es404 = /^404(\.html|\/index\.html)$/.test(rel);
    const ruta = "/" + rel.replace(/index\.html$/, "");
    const raw = fs.readFileSync(file, "utf8");
    // El marcado que importa es el visible: los href dentro de <script> son plantillas de JS.
    const html = raw.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");

    const title = /<title>([^<]*)<\/title>/.exec(raw)?.[1];
    const description = /<meta name="description" content="([^"]*)"/.exec(raw)?.[1];
    const robots = /<meta name="robots" content="([^"]*)"/.exec(raw)?.[1] ?? "";
    /** @type {Map<string, string>} */
    const alternates = new Map();
    for (const m of raw.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)) alternates.set(m[1] ?? "", m[2] ?? "");

    const pagina = {
      ruta,
      url: new URL(ruta, `${dominio}/`).href,
      lang: /<html[^>]*\blang="([^"]+)"/.exec(raw)?.[1] ?? "",
      title: title != null ? decodificar(title).trim() : null,
      description: description != null ? decodificar(description).trim() : null,
      noindex: /noindex/i.test(robots),
      canonical: /<link rel="canonical" href="([^"]+)"/.exec(raw)?.[1] ?? null,
      alternates,
    };
    if (!es404) paginas.push(pagina);

    // ── Marcadores sin sustituir ──
    const marcadores = html.match(/\{\{\s*[\w.]+\s*\}\}/g);
    if (marcadores) errores.push(`${ruta} — marcadores sin sustituir: ${[...new Set(marcadores)].join(", ")}`);

    // ── Enlaces internos ──
    for (const m of html.matchAll(/href="(\/[^"#][^"]*)"/g)) {
      const destino = m[1] ?? "";
      if (destino.startsWith("//")) continue;
      if (/\.(css|js|xml|txt|json|webmanifest|svg|png|jpe?g|webp|avif|ico|pdf)(\?.*)?$/.test(destino)) {
        if (!fs.existsSync(path.join(dist, decodeURI(destino.split("?")[0] ?? "")))) errores.push(`${ruta} — recurso inexistente: ${destino}`);
        continue;
      }
      if (!existeRuta(dist, destino)) rotos.set(destino, (rotos.get(destino) ?? 0) + 1);
    }

    // ── Imágenes ──
    for (const m of html.matchAll(/<img[^>]+src="(\/[^"]+)"/g)) {
      const src = (m[1] ?? "").split("?")[0] ?? "";
      if (!src.startsWith("//") && !fs.existsSync(path.join(dist, decodeURI(src)))) errores.push(`${ruta} — imagen inexistente: ${src}`);
    }
    for (const m of html.matchAll(/<img((?:(?!>)[\s\S])*)>/g)) if (!/(?:^|\s)alt(?:\s*=|\s|\/|$)/.test(m[1] ?? "")) avisos.push(`${ruta} — <img> sin atributo alt`);

    if (es404) continue;

    // ── noindex ──
    if (pagina.noindex) {
      if (produccion && !permitidas.has(ruta))
        errores.push(`${ruta} — noindex en producción (si es a propósito, añádela a seo.noindex_permitido)`);
      continue; // lo demás solo importa en páginas indexables
    }
    if (!produccion) continue;

    // ── Metadatos ──
    if (!pagina.title || pagina.title.length < 3) errores.push(`${ruta} — sin <title> útil`);
    else if (pagina.title.length >= MAX_TITLE) errores.push(`${ruta} — <title> de ${pagina.title.length} caracteres (máx. ${MAX_TITLE - 1}): «${pagina.title}»`);
    if (!pagina.description) errores.push(`${ruta} — sin meta description`);
    else if (pagina.description.length >= MAX_DESCRIPTION)
      errores.push(`${ruta} — description de ${pagina.description.length} caracteres (máx. ${MAX_DESCRIPTION - 1})`);
    else if (pagina.description.length < 50) avisos.push(`${ruta} — description muy corta (${pagina.description.length} caracteres)`);

    if (!pagina.canonical) errores.push(`${ruta} — sin enlace canónico`);
    else if (pagina.canonical !== pagina.url) avisos.push(`${ruta} — canonical apunta a otra URL: ${pagina.canonical}`);
    if (!/application\/ld\+json/.test(raw)) avisos.push(`${ruta} — sin datos estructurados`);

    const h1 = (html.match(/<h1[\s>]/g) ?? []).length;
    if (h1 === 0) avisos.push(`${ruta} — sin h1`);
    if (h1 > 1) avisos.push(`${ruta} — ${h1} elementos h1 (debería haber uno)`);
  }

  for (const [destino, n] of rotos) errores.push(`enlace roto: ${destino} (en ${n} página${n === 1 ? "" : "s"})`);

  const indexables = paginas.filter((p) => !p.noindex);

  // ── Títulos y descriptions únicos ──
  if (produccion) {
    for (const campo of /** @type {const} */ (["title", "description"])) {
      /** @type {Map<string, string[]>} */
      const vistos = new Map();
      for (const p of indexables) {
        const v = p[campo];
        if (v) vistos.set(v, [...(vistos.get(v) ?? []), p.ruta]);
      }
      for (const [v, rutas] of vistos)
        if (rutas.length > 1) errores.push(`${campo} repetido en ${rutas.join(", ")}: «${v.length > 70 ? `${v.slice(0, 70)}…` : v}»`);
    }
  }

  // ── hreflang recíproco ──
  const porUrl = new Map(paginas.map((p) => [p.url, p]));
  for (const p of indexables) {
    if (!p.alternates.size) continue;
    const propio = [...p.alternates].find(([hl]) => hl === p.lang);
    if (!propio || propio[1] !== p.url) errores.push(`${p.ruta} — hreflang sin autorreferencia (${p.lang} → ${p.url})`);
    for (const [hl, url] of p.alternates) {
      if (!url.startsWith(`${dominio}/`)) {
        errores.push(`${p.ruta} — hreflang ${hl} fuera del dominio: ${url}`);
        continue;
      }
      const otra = porUrl.get(url);
      if (!otra) {
        errores.push(`${p.ruta} — hreflang ${hl} apunta a una página que no existe: ${url}`);
        continue;
      }
      if (hl === "x-default" || otra === p) continue;
      if (otra.noindex) errores.push(`${p.ruta} — hreflang ${hl} apunta a una página con noindex: ${otra.ruta}`);
      else if (otra.alternates.get(p.lang) !== p.url)
        errores.push(`${p.ruta} — hreflang no recíproco: ${otra.ruta} no apunta de vuelta a ${p.ruta} (${p.lang})`);
    }
  }

  // ── robots.txt ──
  const robots = path.join(dist, "robots.txt");
  if (!fs.existsSync(robots)) errores.push("falta robots.txt");
  else if (produccion && /^Disallow:\s*\/\s*$/m.test(fs.readFileSync(robots, "utf8"))) errores.push("robots.txt bloquea todo el sitio en producción");
  if (!produccion) avisos.push("web no indexable (seo.index: false): no se revisan títulos, descriptions ni hreflang");
  for (const f of ["sitemap-index.xml", "llms.txt"]) if (!fs.existsSync(path.join(dist, f))) errores.push(`falta ${f}`);

  return { errores, avisos, paginas };
}

/**
 * @param {string[]} lista
 * @returns {[string, number][]}
 */
function agrupar(lista) {
  /** @type {Map<string, number>} */
  const n = new Map();
  for (const item of lista) n.set(item, (n.get(item) ?? 0) + 1);
  return [...n.entries()];
}

/**
 * Verificación completa de una web: dist/ y vercel.json. La usan `main` y `nucleo qa`.
 * @param {string} raiz
 * @param {Brief} [brief]
 * @returns {{ errores: string[], avisos: string[], paginas: Pagina[] }}
 */
export function verificarWeb(raiz, brief = leerBrief(raiz)) {
  const { errores, avisos, paginas } = verificarDist(path.join(raiz, "dist"), brief);

  // vercel.json sincronizado con el núcleo.
  if (fs.existsSync(path.join(raiz, "vercel.json"))) {
    try {
      if (fs.readFileSync(path.join(raiz, "vercel.json"), "utf8") !== vercelEsperado(raiz, brief))
        errores.push("vercel.json no está al día: ejecuta `nucleo vercel`");
    } catch (e) {
      errores.push(e instanceof Error ? e.message : String(e));
    }
  } else avisos.push("no hay vercel.json: ejecuta `nucleo vercel`");
  return { errores, avisos, paginas };
}

/**
 * @param {string} raiz
 * @param {string[]} args
 */
export async function main(raiz, args) {
  const dist = path.join(raiz, "dist");
  if (!fs.existsSync(dist)) {
    console.error("\n  ✖  No existe dist/. Ejecuta el build primero.\n");
    return 1;
  }
  const brief = leerBrief(raiz);
  const { errores, avisos, paginas } = verificarWeb(raiz, brief);

  console.log(`\n  Verificación de ${paginas.length + 1} páginas (${brief.seo.index ? "producción" : "no indexable"})`);
  console.log(`  ${"─".repeat(52)}`);
  if (!errores.length && !avisos.length) {
    console.log("  ✓  Sin problemas.\n");
    return 0;
  }
  if (errores.length) {
    console.log(`\n  ✖  ${errores.length} error${errores.length === 1 ? "" : "es"}:`);
    for (const [m, n] of agrupar(errores).slice(0, 40)) console.log(`     · ${m}${n > 1 ? `  (×${n})` : ""}`);
  }
  if (avisos.length) {
    console.log(`\n  ⚠  ${avisos.length} aviso${avisos.length === 1 ? "" : "s"}:`);
    for (const [m, n] of agrupar(avisos).slice(0, 40)) console.log(`     · ${m}${n > 1 ? `  (×${n})` : ""}`);
  }
  console.log("");
  return errores.length && args.includes("--strict") ? 1 : 0;
}
