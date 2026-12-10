/** /llms.txt (https://llmstxt.org): índice para modelos de lenguaje, en el idioma por defecto. */
import type { APIRoute } from "astro";
import { brief } from "virtual:nucleo/config";
import { modulo } from "virtual:nucleo/llms";
import { construirLlms } from "../lib/llms.ts";

export const prerender = true;

export const GET: APIRoute = async () => {
  const lang = brief.idiomas[0] ?? "es";
  const secciones = (await modulo.secciones?.(lang)) ?? [];
  const extra = (await modulo.datosClave?.(lang)) ?? [];
  return new Response(construirLlms(brief, lang, secciones, extra), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
