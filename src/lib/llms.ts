/**
 * llms.txt (https://llmstxt.org) y llms-full.txt.
 *
 * El núcleo escribe la cabecera y los datos clave del negocio desde el brief; las
 * secciones de contenido (servicios, equipo, blog…) las aporta cada web con un
 * módulo propio, configurado en `nucleo({ llms: "./src/llms.ts" })`:
 *
 *   import type { ModuloLlms } from "@miwebpymes/nucleo/lib/llms";
 *   export const secciones: ModuloLlms["secciones"] = async (lang) => [
 *     { titulo: "Servicios", enlaces: [{ titulo: "Fisioterapia deportiva", url: "/deportiva/", descripcion: "…" }] },
 *   ];
 *   export const completo: ModuloLlms["completo"] = async (lang) => "## Servicios\n\n…";
 */
import { tx, type Brief, type Lang } from "../brief/schema.mjs";
import { abs } from "./url.ts";
import { textoHorario } from "./horario.ts";

export interface EnlaceLlms {
  titulo: string;
  /** Ruta ("/servicios/") o URL absoluta. */
  url: string;
  descripcion?: string;
  hijos?: EnlaceLlms[];
}

export interface SeccionLlms {
  titulo: string;
  enlaces?: EnlaceLlms[];
  /** Líneas de texto libre (Markdown). */
  lineas?: string[];
}

export interface ModuloLlms {
  /** Secciones del índice llms.txt. */
  secciones?: (lang: Lang) => SeccionLlms[] | Promise<SeccionLlms[]>;
  /** Contenido completo en Markdown para llms-full.txt. */
  completo?: (lang: Lang) => string | Promise<string>;
  /** Líneas extra en "Datos clave" (forma de trabajo, avisos del sector…). */
  datosClave?: (lang: Lang) => string[] | Promise<string[]>;
}

const L = {
  es: {
    demo: (a: string) => `Nota: web de demostración de ${a}. El negocio y los datos son ficticios.`,
    clave: "Datos clave:",
    que: "Qué es",
    dir: "Dirección",
    horario: "Horario",
    contacto: "Contacto",
    tel: "teléfono",
    idiomas: "Idiomas de la web",
    completo: "Contenido completo en texto",
  },
  en: {
    demo: (a: string) => `Note: demo website by ${a}. The business and all data are fictitious.`,
    clave: "Key facts:",
    que: "What it is",
    dir: "Address",
    horario: "Opening hours",
    contacto: "Contact",
    tel: "phone",
    idiomas: "Site languages",
    completo: "Full content as text",
  },
} as const;

function lineaEnlace(e: EnlaceLlms, dominio: string, nivel = 0): string[] {
  const url = /^https?:/.test(e.url) ? e.url : abs(e.url, dominio);
  const linea = `${"  ".repeat(nivel)}- [${e.titulo}](${url})${e.descripcion ? `: ${e.descripcion}` : ""}`;
  return [linea, ...(e.hijos ?? []).flatMap((h) => lineaEnlace(h, dominio, nivel + 1))];
}

/** Cabecera común: título, resumen y nota de demo. */
function cabecera(brief: Brief, lang: Lang) {
  const b = brief.business;
  const l = L[lang];
  return [`# ${b.name}`, "", `> ${tx(b.description, lang)}`, "", ...(brief.demo.enabled ? [l.demo(brief.demo.agency), ""] : [])];
}

export function construirLlms(brief: Brief, lang: Lang, secciones: SeccionLlms[], datosExtra: string[] = []): string {
  const b = brief.business;
  const l = L[lang];
  const c = b.contact;
  const sede = b.locations[0];
  const horas = textoHorario(sede?.hours ?? b.hours, lang);
  const out = [
    ...cabecera(brief, lang),
    l.clave,
    "",
    `- ${l.que}: ${tx(b.sector, lang)}${sede ? ` (${sede.city})` : ""}. ${tx(b.claim, lang)}.`,
    ...b.locations.map((s) => `- ${l.dir}${s.label ? ` (${tx(s.label, lang)})` : ""}: ${s.street}, ${s.postal_code} ${s.city} (${s.region}, ${s.country}).`),
    ...(horas.length ? [`- ${l.horario}: ${horas.join("; ")}.${b.hours_note ? ` ${tx(b.hours_note, lang)}.` : ""}`] : []),
    `- ${l.contacto}: ${l.tel} ${c.phone} · email ${c.email}${c.whatsapp ? ` · WhatsApp +${c.whatsapp}` : ""}.`,
    `- ${l.idiomas}: ${brief.idiomas.join(", ")}.`,
    ...datosExtra.map((d) => `- ${d}`),
    "",
  ];
  for (const s of secciones) {
    out.push(`## ${s.titulo}`, "");
    for (const e of s.enlaces ?? []) out.push(...lineaEnlace(e, b.domain));
    if (s.lineas?.length) out.push(...(s.enlaces?.length ? [""] : []), ...s.lineas);
    out.push("");
  }
  out.push("## Optional", "", `- [${l.completo}](${abs("/llms-full.txt", b.domain)})`, `- [Sitemap](${abs("/sitemap-index.xml", b.domain)})`, "");
  return out.join("\n");
}

export function construirLlmsCompleto(brief: Brief, lang: Lang, cuerpo: string): string {
  return [...cabecera(brief, lang), cuerpo.trim(), ""].join("\n");
}

/** robots.txt: todo abierto (buscadores e IA bienvenidos) o, en preproducción, todo cerrado. */
export function construirRobots(brief: Brief): string {
  if (!brief.seo.index)
    return ["# Web no indexable (seo.index: false en brand/brief.json).", "User-agent: *", "Disallow: /", ""].join("\n");
  return ["User-agent: *", "Allow: /", "", `Sitemap: ${abs("/sitemap-index.xml", brief.business.domain)}`, ""].join("\n");
}
