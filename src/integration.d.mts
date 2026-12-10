/**
 * Lee el brief de las opciones o del disco y lo valida.
 * @param {OpcionesNucleo["brief"]} origen
 * @param {string} raiz
 * @returns {{ brief: Brief, archivo: string | null }}
 */
export function cargarBrief(origen: OpcionesNucleo["brief"], raiz: string): {
    brief: Brief;
    archivo: string | null;
};
/**
 * Fuentes de Astro desde el brief: titulares en --fuente-titulos y texto en --fuente-texto.
 * @param {Brief} brief
 */
export function fuentes(brief: Brief): {
    provider: import("astro").FontProvider<never>;
    name: string;
    cssVariable: string;
    weights: (string | number)[];
    styles: ("normal" | "italic")[];
    subsets: string[];
    fallbacks: string[];
}[];
/**
 * @param {OpcionesNucleo} [opciones]
 * @returns {import("astro").AstroIntegration}
 */
export default function nucleo(opciones?: OpcionesNucleo): import("astro").AstroIntegration;
export type Brief = import("./brief/schema.mjs").Brief;
export type OpcionesNucleo = {
    /**
     * El brief (objeto importado del JSON) o su ruta desde la raíz. Por defecto "brand/brief.json".
     */
    brief?: unknown;
    /**
     * Módulo de la web con las secciones de llms.txt (p. ej. "./src/llms.ts").
     */
    llms?: string | undefined;
    /**
     * Filtro extra del sitemap (true = incluir).
     */
    sitemapFiltro?: ((url: string) => boolean) | undefined;
    /**
     * Añade al sitemap las alternativas de idioma (xhtml:link).
     * Solo sirve si las páginas traducidas tienen la misma ruta con el prefijo del idioma
     * (/blog/x/ ↔ /en/blog/x/): el sitemap las empareja por la ruta, no por el contenido.
     * Por defecto no: el hreflang va en el HTML de cada página, completo y recíproco.
     */
    sitemapHreflang?: boolean | undefined;
};
