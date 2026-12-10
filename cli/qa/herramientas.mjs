// @ts-check
/**
 * Herramientas pesadas de `nucleo qa` (playwright, @axe-core/playwright, linkinator y @lhci/cli).
 *
 * No son dependencias del núcleo: si lo fueran, Vercel las instalaría en cada build de cada
 * web (cientos de MB y un navegador). Se instalan **una vez por máquina** en una caché, con el
 * `package.json` y el `package-lock.json` de `cli/qa/herramientas/` (versiones exactas, también
 * las transitivas) y `npm ci --ignore-scripts`. La carpeta de la caché lleva el hash del lockfile:
 * al cambiar una versión en el núcleo, se instala otra caché sin tocar la anterior.
 *
 * Caché: `$NUCLEO_QA_CACHE` o `~/.cache/miwebpymes-nucleo-qa/<hash>`.
 * Chromium: el de playwright (`playwright install chromium`, en su caché habitual). Lo usan axe y Lighthouse.
 */
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ORIGEN = fileURLToPath(new URL("./herramientas/", import.meta.url));

/** Versiones fijadas (las de cli/qa/herramientas/package.json). */
export function versiones() {
  return /** @type {Record<string, string>} */ (JSON.parse(fs.readFileSync(path.join(ORIGEN, "package.json"), "utf8")).dependencies);
}

/** Carpeta de la caché para este lockfile. */
export function carpetaCache() {
  const hash = crypto.createHash("sha256").update(fs.readFileSync(path.join(ORIGEN, "package-lock.json"))).digest("hex").slice(0, 12);
  const base = process.env.NUCLEO_QA_CACHE || path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"), "miwebpymes-nucleo-qa");
  return path.join(base, hash);
}

/**
 * Re-exporta lo que usa el QA; vive dentro de la caché para que Node resuelva sus node_modules.
 */
const CARGADOR = `export * as playwright from "playwright";
export { default as AxeBuilder } from "@axe-core/playwright";
export { LinkChecker } from "linkinator";
`;

/**
 * @typedef {object} Herramientas
 * @property {any} playwright
 * @property {any} AxeBuilder
 * @property {any} LinkChecker
 * @property {string} lhci        ruta al CLI de Lighthouse CI
 * @property {string} chrome      ejecutable de Chromium
 * @property {Record<string, string>} versiones
 */

/**
 * Instala (si hace falta) y carga las herramientas.
 * @param {(m: string) => void} [log]
 * @returns {Promise<Herramientas>}
 */
export async function prepararHerramientas(log = () => {}) {
  const dir = carpetaCache();
  const marca = path.join(dir, ".instalado");
  if (!fs.existsSync(marca)) {
    log(`instalando las herramientas de QA en ${dir} (solo la primera vez)…`);
    const tmp = `${dir}.tmp-${process.pid}`;
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    for (const f of ["package.json", "package-lock.json"]) fs.copyFileSync(path.join(ORIGEN, f), path.join(tmp, f));
    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    const r = spawnSync(npm, ["ci", "--ignore-scripts", "--no-audit", "--no-fund", "--loglevel=error"], { cwd: tmp, stdio: "inherit" });
    if (r.status !== 0) {
      fs.rmSync(tmp, { recursive: true, force: true });
      throw new Error("no se pudieron instalar las herramientas de QA (npm ci).");
    }
    fs.writeFileSync(path.join(tmp, "cargar.mjs"), CARGADOR);
    fs.writeFileSync(path.join(tmp, ".instalado"), new Date().toISOString());
    fs.rmSync(dir, { recursive: true, force: true });
    fs.renameSync(tmp, dir);
  }

  const m = await import(pathToFileURL(path.join(dir, "cargar.mjs")).href);
  let chrome = m.playwright.chromium.executablePath();
  if (!fs.existsSync(chrome)) {
    log("descargando Chromium de playwright (solo la primera vez)…");
    const r = spawnSync(process.execPath, [path.join(dir, "node_modules/playwright/cli.js"), "install", "chromium"], { stdio: "inherit" });
    if (r.status !== 0) throw new Error("no se pudo instalar Chromium (playwright install chromium).");
    chrome = m.playwright.chromium.executablePath();
  }
  return {
    playwright: m.playwright,
    AxeBuilder: m.AxeBuilder,
    LinkChecker: m.LinkChecker,
    lhci: path.join(dir, "node_modules/@lhci/cli/src/cli.js"),
    chrome,
    versiones: versiones(),
  };
}
