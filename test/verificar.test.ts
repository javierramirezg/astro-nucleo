import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { parsearBrief } from "../src/brief/schema.mjs";
import { verificarDist } from "../cli/verificar.mjs";
import { construirCsp, construirVercel, normalizarRedirecciones } from "../cli/vercel.mjs";
import { ejemplo } from "./ayuda.ts";

const D = "https://fisio-brisa.example";
const brief = parsearBrief(ejemplo());
const tmp: string[] = [];
after(() => tmp.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

interface Pag {
  lang?: string;
  title?: string;
  description?: string;
  noindex?: boolean;
  alternates?: Record<string, string>;
  body?: string;
}

function pagina(ruta: string, p: Pag = {}) {
  const lang = p.lang ?? "es-ES";
  const title = p.title ?? `Página ${ruta} | Brisa`;
  const description = p.description ?? `Descripción única y suficientemente larga de la página ${ruta} para el buscador.`;
  const alts = Object.entries(p.alternates ?? {})
    .map(([hl, r]) => `<link rel="alternate" hreflang="${hl}" href="${D}${r}">`)
    .join("");
  return `<!doctype html><html lang="${lang}"><head><title>${title}</title><meta name="description" content="${description}"><meta name="robots" content="${p.noindex ? "noindex, follow" : "index, follow"}"><link rel="canonical" href="${D}${ruta}">${alts}<script type="application/ld+json">{}</script></head><body><h1>T</h1>${p.body ?? ""}</body></html>`;
}

/** Crea un dist/ falso: { "/": {...}, "/en/": {...} }. */
function dist(paginas: Record<string, Pag>, extra: Record<string, string> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nucleo-dist-"));
  tmp.push(dir);
  for (const [ruta, p] of Object.entries(paginas)) {
    const f = path.join(dir, ruta, "index.html");
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, pagina(ruta, p));
  }
  const ficheros = { "robots.txt": "User-agent: *\nAllow: /\n", "sitemap-index.xml": "<x/>", "llms.txt": "# x", "404.html": "<html><head><meta name=\"robots\" content=\"noindex\"></head></html>", ...extra };
  for (const [f, c] of Object.entries(ficheros)) fs.writeFileSync(path.join(dir, f), c);
  return dir;
}

const par = {
  "/": { alternates: { "es-ES": "/", en: "/en/", "x-default": "/" } },
  "/en/": { lang: "en", alternates: { "es-ES": "/", en: "/en/", "x-default": "/" } },
};

describe("nucleo verificar", () => {
  it("una web correcta no da errores", () => {
    const r = verificarDist(dist(par), brief);
    assert.deepEqual(r.errores, []);
    assert.equal(r.paginas.length, 2);
  });

  it("detecta hreflang no recíproco y sin autorreferencia", () => {
    const r = verificarDist(dist({ "/": par["/"], "/en/": { lang: "en", alternates: { en: "/en/" } } }), brief);
    assert.ok(r.errores.some((e) => e.includes("hreflang no recíproco") && e.includes("/en/")), r.errores.join("\n"));
    const r2 = verificarDist(dist({ "/": { alternates: { en: "/en/" } }, "/en/": par["/en/"] }), brief);
    assert.ok(r2.errores.some((e) => e.includes("sin autorreferencia")));
  });

  it("detecta hreflang hacia una página que no existe", () => {
    const r = verificarDist(dist({ "/": { alternates: { "es-ES": "/", en: "/en/nada/" } } }), brief);
    assert.ok(r.errores.some((e) => e.includes("no existe") && e.includes("/en/nada/")));
  });

  it("title < 60 y description < 155, y los dos únicos", () => {
    const largo = "T".repeat(60);
    const r = verificarDist(
      dist({
        "/a/": { title: largo },
        "/b/": { description: "D".repeat(155) },
        "/c/": { title: "Igual | Brisa", description: "Misma descripción repetida en dos páginas distintas de la web." },
        "/d/": { title: "Igual | Brisa", description: "Misma descripción repetida en dos páginas distintas de la web." },
      }),
      brief,
    );
    assert.ok(r.errores.some((e) => e.startsWith("/a/ — <title> de 60 caracteres")));
    assert.ok(r.errores.some((e) => e.startsWith("/b/ — description de 155 caracteres")));
    assert.ok(r.errores.some((e) => e.startsWith("title repetido en /c/, /d/")));
    assert.ok(r.errores.some((e) => e.startsWith("description repetido en /c/, /d/")));
    // 59 caracteres sí vale.
    assert.deepEqual(verificarDist(dist({ "/a/": { title: "T".repeat(59) } }), brief).errores, []);
  });

  it("cuenta caracteres, no entidades HTML", () => {
    const r = verificarDist(dist({ "/a/": { title: `${"T".repeat(50)} &amp; Brisa` } }), brief);
    assert.deepEqual(r.errores, []);
  });

  it("no admite noindex en producción salvo la 404 y las permitidas", () => {
    const r = verificarDist(dist({ "/": {}, "/gracias/": { noindex: true } }), brief);
    assert.ok(r.errores.some((e) => e.startsWith("/gracias/ — noindex en producción")));
    const permitido = parsearBrief({ ...ejemplo(), seo: { noindex_permitido: ["/gracias/"] } });
    assert.deepEqual(verificarDist(dist({ "/": {}, "/gracias/": { noindex: true } }), permitido).errores, []);
  });

  it("en una web no indexable, noindex es lo esperado", () => {
    const pre = parsearBrief({ ...ejemplo(), seo: { index: false } });
    const r = verificarDist(dist({ "/": { noindex: true } }, { "robots.txt": "User-agent: *\nDisallow: /\n" }), pre);
    assert.deepEqual(r.errores, []);
  });

  it("robots.txt no puede bloquear el sitio en producción", () => {
    const r = verificarDist(dist({ "/": {} }, { "robots.txt": "User-agent: *\nDisallow: /\n" }), brief);
    assert.ok(r.errores.includes("robots.txt bloquea todo el sitio en producción"));
  });

  it("<img> sin alt es un aviso; alt vacío (también como «alt» a secas, como lo escribe Astro 7) no", () => {
    const r = verificarDist(dist({ "/": { body: '<img src="/og.jpg" alt><img src="/og.jpg" alt="" class="x"><img src="/og.jpg" data-alt="x">' } }, { "og.jpg": "x" }), brief);
    assert.equal(r.avisos.filter((a) => a.includes("sin atributo alt")).length, 1);
  });

  it("detecta enlaces internos rotos y recursos que faltan", () => {
    const r = verificarDist(dist({ "/": { body: '<a href="/no-existe/">x</a><a href="/">y</a><img src="/falta.png" alt="">' } }), brief);
    assert.ok(r.errores.includes("enlace roto: /no-existe/ (en 1 página)"));
    assert.ok(r.errores.some((e) => e.includes("recurso inexistente: /falta.png") || e.includes("imagen inexistente: /falta.png")));
  });
});

describe("nucleo vercel", () => {
  it("cabeceras de clinica sin interest-cohort, con COOP y CSP report-only", () => {
    const v = JSON.parse(construirVercel(brief));
    const todas = v.headers.find((h: { source: string }) => h.source === "/(.*)").headers as { key: string; value: string }[];
    const k = Object.fromEntries(todas.map((h) => [h.key, h.value]));
    assert.equal(k["Permissions-Policy"], "camera=(), microphone=(), geolocation=()");
    assert.equal(k["Cross-Origin-Opener-Policy"], "same-origin");
    assert.ok(k["Content-Security-Policy-Report-Only"]);
    assert.equal(k["Content-Security-Policy"], undefined);
    assert.equal(v.trailingSlash, true);
  });

  it("la CSP incluye GTM, GA, Web3Forms, Supabase y los hosts extra", () => {
    const b = parsearBrief({ ...ejemplo(), csp: { extra_hosts: ["widget.reservas.example"] }, forms: { ...ejemplo().forms, supabase: { url: "https://abc.supabase.co", anon_key: "x" } } });
    const csp = construirCsp(b);
    for (const o of ["https://www.googletagmanager.com", "https://*.google-analytics.com", "https://api.web3forms.com", "https://abc.supabase.co", "https://widget.reservas.example"])
      assert.ok(csp.includes(o), o);
    assert.match(csp, /object-src 'none'/);
  });

  it("añade las redirecciones de redirecciones.json (301 por defecto)", () => {
    const red = normalizarRedirecciones([{ desde: "/viejo", hacia: "/nuevo/" }, { source: "/a", destination: "/b/", permanent: false }]);
    const v = JSON.parse(construirVercel(brief, { redirecciones: red }));
    assert.deepEqual(v.redirects, [
      { source: "/viejo", destination: "/nuevo/", permanent: true },
      { source: "/a", destination: "/b/", permanent: false },
    ]);
    assert.throws(() => normalizarRedirecciones([{ desde: "sin-barra", hacia: "/x/" }]));
  });

  it("vercel.local.json añade listas y sustituye el resto", () => {
    const v = JSON.parse(construirVercel(brief, { local: { headers: [{ source: "/api/(.*)", headers: [] }], cleanUrls: false } }));
    assert.equal(v.headers.length, 4);
    assert.equal(v.cleanUrls, false);
  });
});
