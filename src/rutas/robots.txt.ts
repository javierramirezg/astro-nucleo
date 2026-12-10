/** /robots.txt (ruta inyectada por la integración). */
import type { APIRoute } from "astro";
import { brief } from "virtual:nucleo/config";
import { construirRobots } from "../lib/llms.ts";

export const prerender = true;

export const GET: APIRoute = () => new Response(construirRobots(brief), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
