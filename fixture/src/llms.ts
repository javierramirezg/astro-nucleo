/** Secciones de llms.txt y llms-full.txt propias de esta web. */
import { getCollection } from "astro:content";
import type { ModuloLlms } from "@miwebpymes/nucleo/lib/llms";
import { site } from "./config/site";

const posts = (lang: string) => getCollection("blog", (p) => p.id.startsWith(`${lang}/`));

export const secciones: ModuloLlms["secciones"] = async (lang) => [
  {
    titulo: "Blog",
    enlaces: (await posts(lang)).map((p) => ({ titulo: p.data.title, url: `${site.rutas.blog[lang]}${p.data.slug}/`, descripcion: p.data.description })),
  },
  { titulo: lang === "es" ? "Contacto" : "Contact", enlaces: [{ titulo: lang === "es" ? "Formulario de contacto" : "Contact form", url: site.rutas.contacto[lang] }] },
];

export const completo: ModuloLlms["completo"] = async (lang) =>
  (await posts(lang)).map((p) => `## ${p.data.title}\n\n${p.body?.trim() ?? ""}`).join("\n\n");
