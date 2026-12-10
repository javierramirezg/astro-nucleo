/**
 * Idiomas que publica el núcleo: metadatos de cada uno y utilidades de ruta.
 * El idioma por defecto (el primero de `brief.idiomas`) va sin prefijo; el resto, bajo /<idioma>/.
 * Los textos de interfaz y las rutas de cada web viven en la web, no aquí.
 */
import type { Lang } from "../brief/schema.mjs";

export type { Lang };

export interface Locale {
  /** Atributo lang del <html> y de hreflang. */
  htmlLang: string;
  /** og:locale. */
  ogLocale: string;
  /** Nombre del idioma en su propia lengua. */
  label: string;
  short: string;
}

export const LOCALES: Record<Lang, Locale> = {
  es: { htmlLang: "es-ES", ogLocale: "es_ES", label: "Español", short: "ES" },
  en: { htmlLang: "en", ogLocale: "en_US", label: "English", short: "EN" },
};

/** og:locale de un idioma: el del brief (seo.og_locale) o el del núcleo. */
export const ogLocale = (lang: Lang, propios: Partial<Record<Lang, string>> = {}) => propios[lang] ?? LOCALES[lang].ogLocale;

/** "" para el idioma por defecto, "/en" para el resto. */
export const prefijo = (lang: Lang, porDefecto: Lang = "es") => (lang === porDefecto ? "" : `/${lang}`);

/** Idioma de una ruta ("/en/blog/" → "en"), según los idiomas publicados. */
export function idiomaDeRuta(ruta: string, idiomas: readonly Lang[]): Lang {
  const primero = ruta.split("/").filter(Boolean)[0];
  const encontrado = idiomas.find((l) => l === primero && l !== idiomas[0]);
  return encontrado ?? idiomas[0] ?? "es";
}

/** Textos mínimos que usan los componentes del núcleo. */
export const UI_NUCLEO = {
  es: { saltar: "Saltar al contenido", inicio: "Volver al inicio" },
  en: { saltar: "Skip to content", inicio: "Back to home" },
} as const satisfies Record<Lang, Record<string, string>>;
