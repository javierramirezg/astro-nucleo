// @ts-check
/**
 * `nucleo vercel [--check]`
 *
 * Genera vercel.json desde una base común a todas las webs:
 *  - caché larga para /_astro/ y media para imágenes y fuentes;
 *  - cabeceras de seguridad (las de clinica, sin `interest-cohort`, que ya no existe);
 *  - COOP `same-origin`;
 *  - CSP en **report-only** con los orígenes de GTM, GA, Web3Forms, Supabase y
 *    `brief.csp.extra_hosts`. No pasa a obligatoria hasta 2 semanas sin informes;
 *  - redirecciones 301 de `redirecciones.json`, si existe;
 *  - y, al final, lo propio de la web en `vercel.local.json` (si existe).
 *
 * Con --check no escribe: falla si vercel.json no coincide con lo que generaría.
 */
import fs from "node:fs";
import path from "node:path";
import { leerBrief } from "./comun.mjs";

/** @typedef {import("../src/brief/schema.mjs").Brief} Brief */
/** @typedef {{ source: string, destination: string, permanent?: boolean, statusCode?: number }} Redireccion */
/** @typedef {{ source: string, headers: { key: string, value: string }[] }} Cabecera */

/**
 * Origen de un host del brief ("widget.x.com" → "https://widget.x.com").
 * @param {string} h
 */
const origen = (h) => (/^https:\/\//.test(h) ? h : `https://${h}`);

/**
 * Política CSP (report-only) para esta web.
 * @param {Brief} brief
 */
export function construirCsp(brief) {
  const extra = brief.csp.extra_hosts.map(origen);
  const gtm = ["https://www.googletagmanager.com", "https://*.googletagmanager.com"];
  const ga = ["https://*.google-analytics.com", "https://*.analytics.google.com"];
  const supa = brief.forms.supabase.url ? [new URL(brief.forms.supabase.url).origin] : brief.forms.provider === "supabase" ? ["https://*.supabase.co"] : [];
  const w3f = "https://api.web3forms.com";
  const uniq = (/** @type {string[]} */ l) => [...new Set(l)];

  /** @type {[string, string[]][]} */
  const directivas = [
    ["default-src", ["'self'"]],
    // 'unsafe-inline': el script de Consent Mode y los <script is:inline> de Astro.
    ["script-src", uniq(["'self'", "'unsafe-inline'", ...gtm, ...extra])],
    ["style-src", uniq(["'self'", "'unsafe-inline'", ...extra])],
    ["img-src", uniq(["'self'", "data:", "blob:", ...gtm, ...ga, ...extra])],
    ["font-src", uniq(["'self'", "data:", ...extra])],
    ["connect-src", uniq(["'self'", w3f, ...gtm, ...ga, ...supa, ...extra])],
    ["frame-src", uniq(["'self'", ...gtm, ...extra])],
    ["form-action", uniq(["'self'", w3f])],
    ["base-uri", ["'self'"]],
    ["object-src", ["'none'"]],
    ["frame-ancestors", ["'self'"]],
  ];
  if (brief.csp.report_uri) directivas.push(["report-uri", [brief.csp.report_uri]]);
  return directivas.map(([k, v]) => `${k} ${v.join(" ")}`).join("; ");
}

/**
 * Lee redirecciones.json: [{ "desde": "/viejo", "hacia": "/nuevo/", "permanente": true }]
 * (también admite el formato de Vercel: source/destination/permanent).
 * @param {unknown} datos
 * @returns {Redireccion[]}
 */
export function normalizarRedirecciones(datos) {
  if (!Array.isArray(datos)) throw new Error("redirecciones.json tiene que ser una lista.");
  return datos.map((r, i) => {
    const o = /** @type {Record<string, unknown>} */ (r ?? {});
    const source = o.desde ?? o.source;
    const destination = o.hacia ?? o.destination;
    if (typeof source !== "string" || !source.startsWith("/") || typeof destination !== "string")
      throw new Error(`redirecciones.json[${i}]: hacen falta "desde" (ruta que empieza por /) y "hacia".`);
    const permanent = (o.permanente ?? o.permanent) !== false;
    return { source, destination, permanent };
  });
}

/**
 * @param {Brief} brief
 * @param {{ redirecciones?: Redireccion[], local?: Record<string, unknown> | null }} [extra]
 */
export function construirVercel(brief, extra = {}) {
  /** @type {Cabecera[]} */
  const headers = [
    {
      source: "/_astro/(.*)",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    },
    {
      source: "/(.*)\\.(webp|avif|png|ico|svg|jpg|jpeg|woff2)",
      headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }],
    },
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        { key: "Content-Security-Policy-Report-Only", value: construirCsp(brief) },
      ],
    },
  ];

  /** @type {Record<string, unknown>} */
  const base = {
    $schema: "https://openapi.vercel.sh/vercel.json",
    framework: "astro",
    trailingSlash: true,
    headers,
    ...(extra.redirecciones?.length ? { redirects: extra.redirecciones } : {}),
  };

  // vercel.local.json: las listas se añaden detrás; el resto sustituye.
  for (const [k, v] of Object.entries(extra.local ?? {})) {
    const actual = base[k];
    base[k] = Array.isArray(actual) && Array.isArray(v) ? [...actual, ...v] : v;
  }
  return JSON.stringify(base, null, 2) + "\n";
}

/**
 * @param {string} raiz
 * @param {string} archivo
 */
function leerJson(raiz, archivo) {
  const p = path.join(raiz, archivo);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch (e) {
    throw new Error(`${archivo} no es JSON válido: ${e instanceof Error ? e.message : e}`);
  }
}

/**
 * Contenido que debería tener vercel.json en esta web.
 * @param {string} raiz
 * @param {Brief} [brief]
 */
export function vercelEsperado(raiz, brief = leerBrief(raiz)) {
  const red = leerJson(raiz, "redirecciones.json");
  return construirVercel(brief, {
    redirecciones: red ? normalizarRedirecciones(red) : [],
    local: leerJson(raiz, "vercel.local.json"),
  });
}

/**
 * @param {string} raiz
 * @param {string[]} args
 */
export async function main(raiz, args) {
  let esperado;
  try {
    esperado = vercelEsperado(raiz);
  } catch (e) {
    console.error(`\n  ✖  ${e instanceof Error ? e.message : e}\n`);
    return 1;
  }
  const destino = path.join(raiz, "vercel.json");
  const actual = fs.existsSync(destino) ? fs.readFileSync(destino, "utf8") : null;

  if (args.includes("--check")) {
    if (actual !== esperado) {
      console.error("\n  ✖  vercel.json no está al día con el núcleo (o con redirecciones.json / vercel.local.json).");
      console.error("     Ejecuta `nucleo vercel` y sube el cambio.\n");
      return 1;
    }
    console.log("\n  ✓  vercel.json al día.\n");
    return 0;
  }

  fs.writeFileSync(destino, esperado);
  console.log(`\n  ✓  vercel.json ${actual === esperado ? "ya estaba al día" : "generado"}.\n`);
  return 0;
}
