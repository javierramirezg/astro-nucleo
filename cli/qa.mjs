// @ts-check
/**
 * `nucleo qa [--rapido] [--solo paso[,paso]] [--max-urls N] [--ejecuciones N] [--sin-externos]`
 *
 * Control de calidad completo de una web, en local y en este orden:
 *   1. check          astro check, nucleo marca --check y nucleo vercel --check
 *   2. build          astro build
 *   3. verificar      nucleo verificar --strict (HTML, metadatos, hreflang, noindex, vercel.json)
 *   4. jsonld         JSON-LD parseable, @id referenciados existentes y campos obligatorios de Google
 *   5.                (sirve dist/ con astro preview --ignore-lock en un puerto libre)
 *   6. enlaces        linkinator: enlaces internos rotos = error; externos = aviso
 *   7. axe            WCAG 2.2 AA en móvil y escritorio sobre las URLs del sitemap (hasta --max-urls, 60)
 *   8. lighthouse     Lighthouse CI, móvil y escritorio, 3 ejecuciones sobre una muestra
 *   9. redirecciones  redirecciones.json contra dist/: destinos que existen, sin cadenas ni bucles
 *
 * `--rapido`: sin Lighthouse y axe solo en móvil. `--solo`: solo esos pasos (necesitan dist/).
 * Escribe qa/informe.md y qa/informe.json en la web. Sale con 1 si hay algún error.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { leerBrief } from "./comun.mjs";
import { existeRuta, verificarWeb } from "./verificar.mjs";
import { normalizarRedirecciones } from "./vercel.mjs";
import { prepararHerramientas } from "./qa/herramientas.mjs";
import { validarJsonLd } from "./qa/jsonld.mjs";
import { estadoDe, informeMarkdown, lineasConsola } from "./qa/informe.mjs";
import { CATEGORIAS, evaluarLighthouse, leerOpciones, muestraLighthouse, rutasSitemap } from "./qa/muestra.mjs";
import { revisarRedirecciones } from "./qa/redirecciones.mjs";
import { arrancarPreview } from "./qa/servidor.mjs";

/** @typedef {import("./qa/informe.mjs").ResultadoPaso} ResultadoPaso */
/** @typedef {import("./qa/muestra.mjs").Paso} Paso */
/** @typedef {import("./qa/herramientas.mjs").Herramientas} Herramientas */
/** @typedef {{ errores: string[], avisos: string[], nota?: string, datos?: Record<string, unknown> }} Salida */

const NUCLEO = fileURLToPath(new URL("./nucleo.mjs", import.meta.url));
const VERSION_NUCLEO = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

const NOMBRES = {
  check: "1. astro check, marca y vercel",
  build: "2. Build",
  verificar: "3. verificar --strict",
  jsonld: "4. JSON-LD",
  enlaces: "6. Enlaces (linkinator)",
  axe: "7. Accesibilidad (axe, WCAG 2.2 AA)",
  lighthouse: "8. Lighthouse CI",
  redirecciones: "9. Redirecciones (local)",
};

/** Etiquetas de axe para WCAG 2.2 AA (incluye 2.0 y 2.1, A y AA). */
export const ETIQUETAS_WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

const DISPOSITIVOS = {
  móvil: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  escritorio: { viewport: { width: 1366, height: 900 } },
};

/**
 * Ejecuta un comando y devuelve código y salida.
 * @param {string} cmd
 * @param {string[]} args
 * @param {string} cwd
 */
function ejecutar(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", env: { ...process.env, FORCE_COLOR: "0", ASTRO_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  return { codigo: r.status ?? 1, salida: `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ? String(r.error) : ""}` };
}

/** @param {string} s @param {number} [n] */
const cola = (s, n = 25) => s.trim().split("\n").slice(-n).map((l) => l.replace(/\x1b\[[0-9;]*m/g, ""));

/**
 * Agrupa mensajes repetidos en varias páginas: «mensaje — en 3 páginas: /a/, /b/, /c/».
 * @param {[string, string][]} lista pares [ruta, mensaje]
 */
export function agruparPorMensaje(lista) {
  /** @type {Map<string, string[]>} */
  const m = new Map();
  for (const [ruta, msg] of lista) m.set(msg, [...(m.get(msg) ?? []), ruta]);
  return [...m].map(([msg, rutas]) =>
    rutas.length === 1 ? `${rutas[0]} — ${msg}` : `${msg} — en ${rutas.length} páginas: ${rutas.slice(0, 3).join(", ")}${rutas.length > 3 ? ` y ${rutas.length - 3} más` : ""}`,
  );
}

/** @param {string} s */
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Ejecuta tareas con un máximo en paralelo.
 * @template T
 * @param {T[]} items
 * @param {number} n
 * @param {(item: T) => Promise<void>} fn
 */
async function enParalelo(items, n, fn) {
  const pendientes = [...items];
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    for (let it = pendientes.shift(); it !== undefined; it = pendientes.shift()) await fn(it);
  }));
}

// ───────────────────────────── pasos ─────────────────────────────

/** @param {string} raiz @returns {Salida} */
function pasoCheck(raiz) {
  /** @type {string[]} */
  const errores = [];
  /** @type {string[]} */
  const avisos = [];
  const astro = path.join(raiz, "node_modules", ".bin", "astro");
  const c = ejecutar(astro, ["check"], raiz);
  if (c.codigo !== 0) errores.push(`astro check falló:\n\n\`\`\`\n${cola(c.salida).join("\n")}\n\`\`\``);
  else {
    const n = Number(/(\d+) warnings?/.exec(c.salida)?.[1] ?? 0);
    if (n) avisos.push(`astro check: ${n} aviso${n === 1 ? "" : "s"}`);
  }
  for (const sub of ["marca", "vercel"]) {
    const r = ejecutar(process.execPath, [NUCLEO, sub, "--check"], raiz);
    if (r.codigo !== 0) errores.push(`nucleo ${sub} --check: ${cola(r.salida, 6).filter(Boolean).join(" ").trim()}`);
  }
  return { errores, avisos };
}

/** @param {string} raiz @param {string} carpetaQa @returns {Salida} */
function pasoBuild(raiz, carpetaQa) {
  const r = ejecutar(path.join(raiz, "node_modules", ".bin", "astro"), ["build"], raiz);
  fs.writeFileSync(path.join(carpetaQa, "build.log"), r.salida);
  if (r.codigo !== 0) return { errores: [`astro build falló (qa/build.log):\n\n\`\`\`\n${cola(r.salida).join("\n")}\n\`\`\``], avisos: [] };
  const paginas = /(\d+) page\(s\) built/.exec(r.salida)?.[1];
  return { errores: [], avisos: [], nota: paginas ? `${paginas} páginas construidas.` : undefined };
}

/** @param {string} raiz @param {any} brief @returns {Salida} */
function pasoVerificar(raiz, brief) {
  const { errores, avisos, paginas } = verificarWeb(raiz, brief);
  return { errores, avisos, nota: `${paginas.length + 1} páginas revisadas.` };
}

/** @param {string} dist @returns {Salida} */
function pasoJsonLd(dist) {
  /** @type {[string, string][]} */
  const errores = [];
  /** @type {[string, string][]} */
  const avisos = [];
  /** @type {Set<string>} */
  const tipos = new Set();
  /** @type {[string, string][]} ruta y HTML de las páginas con JSON-LD */
  const paginas = [];
  /** @param {string} dir */
  const recorrer = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) recorrer(full);
      else if (e.name.endsWith(".html")) {
        const html = fs.readFileSync(full, "utf8");
        if (/application\/ld\+json/.test(html)) paginas.push(["/" + path.relative(dist, full).split(path.sep).join("/").replace(/index\.html$/, ""), html]);
      }
    }
  };
  recorrer(dist);
  // Primera pasada: los @id que define cada página (una referencia puede apuntar a otra página de la web).
  const idsSitio = new Set(paginas.flatMap(([, html]) => validarJsonLd(html).ids));
  for (const [ruta, html] of paginas) {
    const r = validarJsonLd(html, { idsSitio });
    r.errores.forEach((m) => errores.push([ruta, m]));
    r.avisos.forEach((m) => avisos.push([ruta, m]));
    r.tipos.forEach((t) => tipos.add(t));
  }
  return { errores: agruparPorMensaje(errores), avisos: agruparPorMensaje(avisos), nota: `${paginas.length} páginas con JSON-LD. Tipos: ${[...tipos].join(", ") || "ninguno"}.` };
}

/**
 * @param {Herramientas} h
 * @param {string} base
 * @param {string} dominio
 * @param {string[]} rutas
 * @param {boolean} externos
 * @returns {Promise<Salida>}
 */
async function pasoEnlaces(h, base, dominio, rutas, externos) {
  const checker = new h.LinkChecker();
  const r = await checker.check({
    path: [...new Set(["/", ...rutas])].map((x) => `${base}${x}`),
    recurse: true,
    // canonical, hreflang, og:url y el JSON-LD apuntan al dominio de producción: se revisan aquí.
    urlRewriteExpressions: [{ pattern: new RegExp(`^${escapar(dominio)}(?=/|$)`), replacement: base }],
    linksToSkip: externos ? [] : [`^(?!${escapar(base)})`],
    checkFragments: true,
    concurrency: 16,
    timeout: 15_000,
    retry: true,
    redirects: "allow",
  });
  /** @type {string[]} */
  const errores = [];
  /** @type {string[]} */
  const avisos = [];
  const ruta = (/** @type {string} */ u) => (u?.startsWith(base) ? u.slice(base.length) || "/" : u);
  let internos = 0;
  let externosN = 0;
  for (const l of /** @type {any[]} */ (r.links)) {
    const interno = String(l.url).startsWith(base);
    if (l.state === "SKIPPED") continue;
    interno ? internos++ : externosN++;
    if (l.state !== "BROKEN" || (l.parent && l.parent === l.url)) continue;
    const m = `${ruta(l.url)} (${l.status || "sin respuesta"}) en ${l.parent ? ruta(l.parent) : "la lista inicial"}`;
    (interno ? errores : avisos).push(interno ? `enlace interno roto: ${m}` : `enlace externo que no responde bien: ${m}`);
  }
  return { errores: [...new Set(errores)], avisos: [...new Set(avisos)], nota: `${internos} enlaces internos y ${externosN} externos comprobados${externos ? "" : " (externos omitidos con --sin-externos)"}.` };
}

/**
 * @param {Herramientas} h
 * @param {string} base
 * @param {string[]} rutas
 * @param {(keyof typeof DISPOSITIVOS)[]} dispositivos
 * @returns {Promise<Salida>}
 */
async function pasoAxe(h, base, rutas, dispositivos) {
  /** @type {[string, string][]} */
  const errores = [];
  /** @type {string[]} */
  const avisos = [];
  const navegador = await h.playwright.chromium.launch({ headless: true });
  try {
    for (const disp of dispositivos) {
      const ctx = await navegador.newContext({ ...DISPOSITIVOS[disp], reducedMotion: "reduce", locale: "es-ES" });
      try {
        await enParalelo(rutas, 4, async (ruta) => {
          const page = await ctx.newPage();
          try {
            const resp = await page.goto(`${base}${ruta}`, { waitUntil: "load", timeout: 30_000 });
            if (!resp || resp.status() >= 400) {
              errores.push([ruta, `${disp}: la página respondió ${resp?.status() ?? "sin respuesta"}`]);
              return;
            }
            await page.waitForTimeout(250);
            const r = await new h.AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze();
            for (const v of r.violations) {
              const donde = v.nodes.slice(0, 2).map((/** @type {any} */ n) => [n.target].flat().join(" ")).join(" | ");
              errores.push([ruta, `${disp}: [${v.id}, ${v.impact}] ${v.help} (${v.nodes.length} elemento${v.nodes.length === 1 ? "" : "s"}: ${donde})`]);
            }
          } catch (e) {
            errores.push([ruta, `${disp}: no se pudo analizar (${e instanceof Error ? e.message.split("\n")[0] : e})`]);
          } finally {
            await page.close();
          }
        });
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await navegador.close();
  }
  errores.sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
  return { errores: agruparPorMensaje(errores), avisos, nota: `${rutas.length} URL${rutas.length === 1 ? "" : "s"} del sitemap × ${dispositivos.join(" y ")}.` };
}

/**
 * Lanza `lhci collect` y resume cada LHR.
 * @param {Herramientas} h
 * @param {string[]} urls
 * @param {"móvil" | "escritorio"} disp
 * @param {number} ejecuciones
 * @param {string} carpetaQa
 * @returns {Promise<import("./qa/muestra.mjs").Ejecucion[]>}
 */
async function lighthouse(h, urls, disp, ejecuciones, carpetaQa) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nucleo-lhci-"));
  try {
    const perfil = path.join(tmp, "chrome");
    const config = {
      ci: {
        collect: {
          url: urls,
          numberOfRuns: ejecuciones,
          chromePath: h.chrome,
          settings: {
            ...(disp === "escritorio" ? { preset: "desktop" } : {}),
            onlyCategories: [...CATEGORIAS],
            chromeFlags: `--headless=new --user-data-dir=${perfil} --no-first-run --no-default-browser-check`,
          },
        },
      },
    };
    fs.writeFileSync(path.join(tmp, "lighthouserc.json"), JSON.stringify(config, null, 2));
    const log = fs.openSync(path.join(carpetaQa, `lighthouse-${disp === "móvil" ? "movil" : "escritorio"}.log`), "w");
    const codigo = await new Promise((resolve) => {
      const p = spawn(process.execPath, [h.lhci, "collect", "--config=./lighthouserc.json"], { cwd: tmp, stdio: ["ignore", log, log], env: { ...process.env, CHROME_PATH: h.chrome } });
      p.on("exit", (c) => resolve(c ?? 1));
    });
    fs.closeSync(log);
    const dir = path.join(tmp, ".lighthouseci");
    const lhrs = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^lhr-.*\.json$/.test(f)) : [];
    if (codigo !== 0 && !lhrs.length) throw new Error(`lhci collect terminó con código ${codigo} (ver qa/lighthouse-*.log)`);
    return lhrs.map((f) => {
      const lhr = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      /** @type {Record<string, number | null>} */
      const puntuaciones = {};
      /** @type {Record<string, string[]>} */
      const fallos = {};
      for (const cat of CATEGORIAS) {
        const c = lhr.categories?.[cat];
        puntuaciones[cat] = c?.score ?? null;
        fallos[cat] = (c?.auditRefs ?? [])
          .filter((/** @type {any} */ a) => a.weight > 0 && typeof lhr.audits[a.id]?.score === "number" && lhr.audits[a.id].score < 1)
          .map((/** @type {any} */ a) => `${lhr.audits[a.id].title}${lhr.audits[a.id].displayValue ? ` ${lhr.audits[a.id].displayValue}` : ""}`);
      }
      return { url: lhr.requestedUrl ?? lhr.finalDisplayedUrl, puntuaciones, fallos };
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * @param {Herramientas} h
 * @param {string} base
 * @param {string[]} muestra
 * @param {number} ejecuciones
 * @param {string} carpetaQa
 * @returns {Promise<Salida>}
 */
async function pasoLighthouse(h, base, muestra, ejecuciones, carpetaQa) {
  /** @type {string[]} */
  const errores = [];
  /** @type {string[]} */
  const avisos = [];
  /** @type {Record<string, unknown>} */
  const tablas = {};
  for (const disp of /** @type {const} */ (["móvil", "escritorio"])) {
    const ejec = await lighthouse(h, muestra.map((r) => `${base}${r}`), disp, ejecuciones, carpetaQa);
    const r = evaluarLighthouse(ejec, disp, { ruta: (u) => (u.startsWith(base) ? u.slice(base.length) || "/" : u) });
    errores.push(...r.errores);
    avisos.push(...r.avisos);
    tablas[disp] = r.tabla;
  }
  return { errores, avisos, nota: `Muestra: ${muestra.map((r) => `\`${r}\``).join(", ")} · ${ejecuciones} ejecuciones por URL (mediana).`, datos: { tablas } };
}

/** @param {string} raiz @param {string} dist @param {string} dominio @returns {Salida} */
function pasoRedirecciones(raiz, dist, dominio) {
  const archivo = path.join(raiz, "redirecciones.json");
  if (!fs.existsSync(archivo)) return { errores: [], avisos: [], nota: "No hay redirecciones.json." };
  let lista;
  try {
    lista = normalizarRedirecciones(JSON.parse(fs.readFileSync(archivo, "utf8")));
  } catch (e) {
    return { errores: [e instanceof Error ? e.message : String(e)], avisos: [] };
  }
  const r = revisarRedirecciones(lista, (ruta) => existeRuta(dist, ruta), dominio);
  return { ...r, nota: `${lista.length} redirecci${lista.length === 1 ? "ón" : "ones"} revisadas contra dist/ (no se prueba ninguna vista previa de Vercel).` };
}

// ───────────────────────────── principal ─────────────────────────────

/**
 * @param {string} raiz
 * @param {string[]} args
 */
export async function main(raiz, args) {
  let opciones;
  try {
    opciones = leerOpciones(args);
  } catch (e) {
    console.error(`\n  ✖  ${e instanceof Error ? e.message : e}\n`);
    return 1;
  }
  const inicio = Date.now();
  const brief = leerBrief(raiz);
  const dominio = brief.business.domain.replace(/\/$/, "");
  const dist = path.join(raiz, "dist");
  const carpetaQa = path.join(raiz, "qa");
  fs.mkdirSync(carpetaQa, { recursive: true });
  const dispositivosAxe = /** @type {(keyof typeof DISPOSITIVOS)[]} */ (opciones.rapido ? ["móvil"] : ["móvil", "escritorio"]);

  console.log(`\n  QA de ${brief.business.name} · núcleo ${VERSION_NUCLEO}${opciones.rapido ? " · rápido" : ""}`);
  console.log(`  ${"─".repeat(60)}`);

  /** @type {ResultadoPaso[]} */
  const pasos = [];
  /** @type {Herramientas | null} */
  let h = null;
  /** @type {import("./qa/servidor.mjs").Servidor | null} */
  let servidor = null;
  let buildRoto = false;
  /** @type {{ base: string, pid: number } | null} */
  let infoServidor = null;

  const pararServidor = async () => {
    if (servidor) {
      const s = servidor;
      servidor = null;
      await s.parar();
    }
  };
  // Ctrl+C: parar el servidor antes de salir.
  const alInterrumpir = async () => {
    await pararServidor();
    process.exit(130);
  };
  process.once("SIGINT", alInterrumpir);
  process.once("SIGTERM", alInterrumpir);

  /**
   * @param {Paso} id
   * @param {() => Salida | Promise<Salida>} fn
   */
  const paso = async (id, fn) => {
    /** @type {ResultadoPaso} */
    let res;
    if (!opciones.pasos.includes(id)) {
      res = { id, nombre: NOMBRES[id], estado: "omitido", segundos: 0, errores: [], avisos: [], nota: opciones.rapido && id === "lighthouse" ? "omitido (--rapido)" : "omitido (--solo)" };
    } else if (id !== "check" && id !== "build" && (buildRoto || !fs.existsSync(dist))) {
      res = { id, nombre: NOMBRES[id], estado: "error", segundos: 0, errores: [buildRoto ? "no se ejecuta: el build falló" : "no existe dist/: ejecuta el build"], avisos: [] };
    } else {
      const t = Date.now();
      let s;
      try {
        s = await fn();
      } catch (e) {
        s = { errores: [`el paso falló: ${e instanceof Error ? e.message : e}`], avisos: [] };
      }
      res = { id, nombre: NOMBRES[id], estado: estadoDe(s.errores, s.avisos), segundos: (Date.now() - t) / 1000, errores: s.errores, avisos: s.avisos, ...(s.nota ? { nota: s.nota } : {}), ...(s.datos ? { datos: s.datos } : {}) };
      if (id === "build" && res.estado === "error") buildRoto = true;
    }
    pasos.push(res);
    for (const l of lineasConsola(res)) console.log(l);
  };

  const conServidor = opciones.pasos.some((p) => p === "enlaces" || p === "axe" || p === "lighthouse");
  try {
    await paso("check", () => pasoCheck(raiz));
    await paso("build", () => pasoBuild(raiz, carpetaQa));
    await paso("verificar", () => pasoVerificar(raiz, brief));
    await paso("jsonld", () => pasoJsonLd(dist));

    // 5. Servidor de dist/ (solo si algún paso lo necesita y hay build).
    /** @type {string | null} */
    let sinServidor = "no hay build";
    if (conServidor && !buildRoto && fs.existsSync(dist)) {
      try {
        h = await prepararHerramientas((m) => console.log(`     ${m}`));
        servidor = await arrancarPreview(raiz, carpetaQa);
        sinServidor = null;
        infoServidor = { base: servidor.base, pid: servidor.pid };
        console.log(`  ·  astro preview en ${servidor.base} (PID ${servidor.pid})`);
      } catch (e) {
        sinServidor = e instanceof Error ? e.message : String(e);
      }
    }
    const rutas = fs.existsSync(dist) ? rutasSitemap(dist) : [];
    const listo = /** @returns {{ h: Herramientas, base: string }} */ () => {
      if (!h || !servidor) throw new Error(`sin servidor de vista previa: ${sinServidor}`);
      return { h, base: servidor.base };
    };
    await paso("enlaces", () => {
      const { h, base } = listo();
      return pasoEnlaces(h, base, dominio, rutas, opciones.externos);
    });
    await paso("axe", async () => {
      const { h, base } = listo();
      const lista = rutas.slice(0, opciones.maxUrls);
      const s = await pasoAxe(h, base, lista, dispositivosAxe);
      if (rutas.length > lista.length) s.avisos.push(`solo se analizan ${lista.length} de ${rutas.length} URLs (--max-urls)`);
      return s;
    });
    await paso("lighthouse", () => {
      const { h, base } = listo();
      const muestra = muestraLighthouse(rutas, { prefijosIdioma: brief.idiomas.slice(1) });
      return pasoLighthouse(h, base, muestra, opciones.ejecuciones, carpetaQa);
    });
  } finally {
    await pararServidor();
    process.off("SIGINT", alInterrumpir);
    process.off("SIGTERM", alInterrumpir);
  }
  await paso("redirecciones", () => pasoRedirecciones(raiz, dist, dominio));

  const segundos = (Date.now() - inicio) / 1000;
  const resultado = pasos.some((p) => p.estado === "error") ? "error" : "ok";
  /** @type {import("./qa/informe.mjs").Informe} */
  const informe = {
    web: brief.business.name,
    dominio,
    fecha: new Date().toISOString(),
    segundos: Math.round(segundos * 10) / 10,
    resultado,
    opciones: { rapido: opciones.rapido, pasos: opciones.pasos, maxUrls: opciones.maxUrls, ejecuciones: opciones.ejecuciones, externos: opciones.externos },
    versiones: { nucleo: VERSION_NUCLEO, ...(h ? /** @type {Herramientas} */ (h).versiones : {}) },
    servidor: infoServidor,
    pasos,
  };
  fs.writeFileSync(path.join(carpetaQa, "informe.json"), JSON.stringify(informe, null, 2) + "\n");
  fs.writeFileSync(path.join(carpetaQa, "informe.md"), informeMarkdown(informe));

  const errores = pasos.reduce((n, p) => n + p.errores.length, 0);
  const avisos = pasos.reduce((n, p) => n + p.avisos.length, 0);
  console.log(`  ${"─".repeat(60)}`);
  console.log(`  ${resultado === "ok" ? "✓  QA correcto" : `✖  QA con ${errores} error${errores === 1 ? "" : "es"}`}${avisos ? ` · ${avisos} aviso${avisos === 1 ? "" : "s"}` : ""} · ${Math.round(segundos)} s`);
  console.log("     Informe: qa/informe.md y qa/informe.json\n");
  return resultado === "ok" ? 0 : 1;
}
