/** /llms-full.txt: todo el contenido editorial en Markdown plano, en el idioma por defecto. */
import type { APIRoute } from "astro";
import { brief } from "virtual:nucleo/config";
import { modulo } from "virtual:nucleo/llms";
import { construirLlmsCompleto } from "../lib/llms.ts";

export const prerender = true;

export const GET: APIRoute = async () => {
  const lang = brief.idiomas[0] ?? "es";
  const cuerpo = (await modulo.completo?.(lang)) ?? "";
  return new Response(construirLlmsCompleto(brief, lang, cuerpo), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
