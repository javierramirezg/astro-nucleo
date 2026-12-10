// @ts-check
/**
 * Integración de Astro del núcleo:
 *
 *   // astro.config.mjs
 *   import { defineConfig } from "astro/config";
 *   import tailwindcss from "@tailwindcss/vite";
 *   import nucleo from "@miwebpymes/nucleo";
 *
 *   export default defineConfig({
 *     integrations: [nucleo({ llms: "./src/llms.ts" })],
 *     vite: { plugins: [tailwindcss()] },
 *   });
 *
 * En `astro:config:setup`:
 *  - lee y valida brand/brief.json (falla con un error legible);
 *  - fija site, trailingSlash, build, compressHTML, i18n y fuentes desde el brief;
 *  - añade el sitemap (con alternativas de idioma solo si se pide: `sitemapHreflang`);
 *  - inyecta /robots.txt, /llms.txt y /llms-full.txt;
 *  - crea los módulos virtuales `virtual:nucleo/config`, `virtual:nucleo/formularios`
 *    y `virtual:nucleo/llms` que usan los componentes.
 *
 * Es JavaScript (con tipos JSDoc) porque Node no ejecuta `.ts` dentro de node_modules
 * y Astro carga la configuración con Node.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fontProviders } from "astro/config";
import sitemap from "@astrojs/sitemap";
import { parsearBrief } from "./brief/schema.mjs";

/** @typedef {import("./brief/schema.mjs").Brief} Brief */

/**
 * @typedef {object} OpcionesNucleo
 * @property {unknown} [brief] El brief (objeto importado del JSON) o su ruta desde la raíz. Por defecto "brand/brief.json".
 * @property {string} [llms] Módulo de la web con las secciones de llms.txt (p. ej. "./src/llms.ts").
 * @property {(url: string) => boolean} [sitemapFiltro] Filtro extra del sitemap (true = incluir).
 * @property {boolean} [sitemapHreflang] Añade al sitemap las alternativas de idioma (xhtml:link).
 *   Solo sirve si las páginas traducidas tienen la misma ruta con el prefijo del idioma
 *   (/blog/x/ ↔ /en/blog/x/): el sitemap las empareja por la ruta, no por el contenido.
 *   Por defecto no: el hreflang va en el HTML de cada página, completo y recíproco.
 */

const NOMBRE = "@miwebpymes/nucleo";
const V = {
  config: "virtual:nucleo/config",
  formularios: "virtual:nucleo/formularios",
  llms: "virtual:nucleo/llms",
};

/** Metadatos de idioma para el sitemap (mismos que lib/i18n.ts). */
const HTML_LANG = { es: "es-ES", en: "en" };

const PROVEEDORES = {
  google: () => fontProviders.google(),
  fontshare: () => fontProviders.fontshare(),
  bunny: () => fontProviders.bunny(),
  fontsource: () => fontProviders.fontsource(),
};

/**
 * Lee el brief de las opciones o del disco y lo valida.
 * @param {OpcionesNucleo["brief"]} origen
 * @param {string} raiz
 * @returns {{ brief: Brief, archivo: string | null }}
 */
export function cargarBrief(origen, raiz) {
  if (origen && typeof origen === "object") return { brief: parsearBrief(origen, "brief"), archivo: null };
  const rel = typeof origen === "string" ? origen : "brand/brief.json";
  const archivo = path.resolve(raiz, rel);
  if (!fs.existsSync(archivo)) throw new Error(`[nucleo] No existe ${rel}. Copia brief.example.json del núcleo y rellénalo.`);
  /** @type {unknown} */
  let datos;
  try {
    datos = JSON.parse(fs.readFileSync(archivo, "utf8"));
  } catch (e) {
    throw new Error(`[nucleo] ${rel} no es JSON válido: ${e instanceof Error ? e.message : e}`);
  }
  return { brief: parsearBrief(datos, `[nucleo] ${rel}`), archivo };
}

/**
 * Configuración de formularios que llega al navegador: solo lo imprescindible.
 * @param {Brief} brief
 */
function configFormularios(brief) {
  const f = brief.forms;
  return {
    provider: f.provider,
    web3formsKey: process.env.PUBLIC_WEB3FORMS_KEY || f.web3forms_key,
    supabase: { url: f.supabase.url, anonKey: f.supabase.anon_key, table: f.supabase.table },
    kinds: f.kinds,
    demo: brief.demo.enabled,
    nombre: brief.business.name,
    nombreLegal: brief.business.legal_name,
  };
}

/**
 * Fuentes de Astro desde el brief: titulares en --fuente-titulos y texto en --fuente-texto.
 * @param {Brief} brief
 */
export function fuentes(brief) {
  const { headings, body } = brief.brand.fonts;
  return [
    [headings, "--fuente-titulos"],
    [body, "--fuente-texto"],
  ].map(([f, cssVariable]) => {
    const fuente = /** @type {Brief["brand"]["fonts"]["body"]} */ (f);
    return {
      provider: PROVEEDORES[fuente.provider](),
      name: fuente.family,
      cssVariable: /** @type {string} */ (cssVariable),
      weights: fuente.weights,
      styles: fuente.styles,
      subsets: fuente.subsets,
      fallbacks: fuente.fallbacks,
    };
  });
}

/**
 * @param {OpcionesNucleo} [opciones]
 * @returns {import("astro").AstroIntegration}
 */
export default function nucleo(opciones = {}) {
  return {
    name: NOMBRE,
    hooks: {
      "astro:config:setup": ({ config, updateConfig, injectRoute, addWatchFile }) => {
        const raiz = fileURLToPath(config.root);
        const { brief, archivo } = cargarBrief(opciones.brief, raiz);
        if (archivo) addWatchFile(archivo);

        const idiomas = brief.idiomas;
        const porDefecto = idiomas[0] ?? "es";
        const multi = idiomas.length > 1;
        const fuera = new Set(["/404/", ...brief.seo.excluir_sitemap, ...brief.seo.noindex_permitido]);
        const llms = opciones.llms ? path.resolve(raiz, opciones.llms) : null;
        if (llms && !fs.existsSync(llms)) throw new Error(`[nucleo] No existe el módulo de llms: ${opciones.llms}`);

        /** @type {Record<string, string>} */
        const modulos = {
          [V.config]: `export const brief = ${JSON.stringify(brief)};`,
          [V.formularios]: `export const config = ${JSON.stringify(configFormularios(brief))};`,
          [V.llms]: llms ? `import * as m from ${JSON.stringify(llms)};\nexport const modulo = m;` : "export const modulo = {};",
        };

        updateConfig({
          site: brief.business.domain,
          trailingSlash: "always",
          // Astro 7 cambia el valor por defecto a "jsx" (quita espacios entre elementos en línea).
          compressHTML: true,
          build: {
            format: "directory",
            // CSS en línea: la primera pintura no espera a ninguna hoja externa (LCP en móvil).
            inlineStylesheets: "always",
          },
          i18n: {
            defaultLocale: porDefecto,
            locales: [...idiomas],
            routing: { prefixDefaultLocale: false, redirectToDefaultLocale: false, fallbackType: "redirect" },
          },
          fonts: fuentes(brief),
          integrations: [
            sitemap({
              filter: (url) => {
                const ruta = new URL(url).pathname;
                return !fuera.has(ruta) && (opciones.sitemapFiltro?.(url) ?? true);
              },
              ...(multi && opciones.sitemapHreflang
                ? { i18n: { defaultLocale: porDefecto, locales: Object.fromEntries(idiomas.map((l) => [l, HTML_LANG[l]])) } }
                : {}),
            }),
          ],
          vite: {
            plugins: [
              {
                name: "nucleo:virtual",
                resolveId(id) {
                  return id in modulos ? `\0${id}` : undefined;
                },
                load(id) {
                  return id.startsWith("\0") ? modulos[id.slice(1)] : undefined;
                },
              },
            ],
          },
        });

        const ruta = (/** @type {string} */ f) => fileURLToPath(new URL(`./rutas/${f}`, import.meta.url));
        injectRoute({ pattern: "/robots.txt", entrypoint: ruta("robots.txt.ts"), prerender: true });
        injectRoute({ pattern: "/llms.txt", entrypoint: ruta("llms.txt.ts"), prerender: true });
        injectRoute({ pattern: "/llms-full.txt", entrypoint: ruta("llms-full.txt.ts"), prerender: true });
      },
      "astro:config:done": ({ injectTypes }) => {
        injectTypes({
          filename: "nucleo.d.ts",
          content: fs.readFileSync(new URL("./virtual.d.ts", import.meta.url), "utf8"),
        });
      },
    },
  };
}
