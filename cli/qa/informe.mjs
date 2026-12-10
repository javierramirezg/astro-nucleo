// @ts-check
/** Informe de `nucleo qa`: consola, qa/informe.md y qa/informe.json. */

/**
 * @typedef {object} ResultadoPaso
 * @property {string} id
 * @property {string} nombre
 * @property {"ok" | "aviso" | "error" | "omitido"} estado
 * @property {number} segundos
 * @property {string[]} errores
 * @property {string[]} avisos
 * @property {string} [nota]
 * @property {Record<string, unknown>} [datos]
 */

/**
 * @typedef {object} Informe
 * @property {string} web
 * @property {string} dominio
 * @property {string} fecha
 * @property {number} segundos
 * @property {"ok" | "error"} resultado
 * @property {Record<string, unknown>} opciones
 * @property {Record<string, string>} versiones
 * @property {{ base: string, pid: number } | null} servidor  astro preview (paso 5), ya parado
 * @property {ResultadoPaso[]} pasos
 */

const ICONO = { ok: "✓", aviso: "⚠", error: "✖", omitido: "·" };

/**
 * @param {string[]} errores
 * @param {string[]} avisos
 * @returns {ResultadoPaso["estado"]}
 */
export const estadoDe = (errores, avisos) => (errores.length ? "error" : avisos.length ? "aviso" : "ok");

/** @param {number} s */
export const duracion = (s) => (s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);

/**
 * Tabla markdown de puntuaciones de Lighthouse.
 * @param {Record<string, Record<string, Record<string, number>>>} tablas dispositivo → ruta → categoría → 0..100
 */
function tablaLighthouse(tablas) {
  const filas = ["| Dispositivo | Página | Rendimiento | Accesibilidad | Buenas prácticas | SEO |", "|---|---|---:|---:|---:|---:|"];
  for (const [disp, porRuta] of Object.entries(tablas))
    for (const [ruta, p] of Object.entries(porRuta))
      filas.push(`| ${disp} | \`${ruta}\` | ${p.performance ?? "–"} | ${p.accessibility ?? "–"} | ${p["best-practices"] ?? "–"} | ${p.seo ?? "–"} |`);
  return filas.join("\n");
}

/**
 * @param {Informe} inf
 * @returns {string}
 */
export function informeMarkdown(inf) {
  const l = [
    `# QA de ${inf.web}`,
    "",
    `- **Resultado:** ${inf.resultado === "ok" ? "✓ correcto" : "✖ con errores"}`,
    `- **Fecha:** ${inf.fecha}`,
    `- **Duración:** ${duracion(inf.segundos)}`,
    `- **Dominio:** ${inf.dominio}`,
    `- **Opciones:** ${Object.entries(inf.opciones).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join(",") : v}`).join(" · ")}`,
    `- **Versiones:** ${Object.entries(inf.versiones).map(([k, v]) => `${k} ${v}`).join(" · ")}`,
    `- **5. Servidor:** ${inf.servidor ? `astro preview --ignore-lock en ${inf.servidor.base} (PID ${inf.servidor.pid}, parado al terminar)` : "no hizo falta"}`,
    "",
    "| Paso | Estado | Errores | Avisos | Duración |",
    "|---|---|---:|---:|---:|",
    ...inf.pasos.map((p) => `| ${p.nombre} | ${ICONO[p.estado]} ${p.estado} | ${p.errores.length} | ${p.avisos.length} | ${p.estado === "omitido" ? "–" : duracion(p.segundos)} |`),
    "",
  ];
  for (const p of inf.pasos) {
    if (p.estado === "omitido" && !p.nota) continue;
    l.push(`## ${ICONO[p.estado]} ${p.nombre}`, "");
    if (p.nota) l.push(p.nota, "");
    const tablas = /** @type {any} */ (p.datos)?.tablas;
    if (tablas && Object.keys(tablas).length) l.push(tablaLighthouse(tablas), "");
    if (p.errores.length) l.push(`**Errores (${p.errores.length})**`, "", ...p.errores.map((e) => `- ${e}`), "");
    if (p.avisos.length) l.push(`**Avisos (${p.avisos.length})**`, "", ...p.avisos.map((e) => `- ${e}`), "");
    if (!p.errores.length && !p.avisos.length && p.estado !== "omitido") l.push("Sin problemas.", "");
  }
  return l.join("\n");
}

/**
 * Resumen de un paso para la consola.
 * @param {ResultadoPaso} p
 * @param {number} [max]
 */
export function lineasConsola(p, max = 15) {
  const l = [`  ${ICONO[p.estado]}  ${p.nombre.padEnd(34)} ${p.estado === "omitido" ? (p.nota ?? "omitido") : duracion(p.segundos)}`];
  for (const [marca, lista] of /** @type {const} */ ([["✖", p.errores], ["⚠", p.avisos]])) {
    for (const m of lista.slice(0, max)) l.push(`       ${marca} ${m}`);
    if (lista.length > max) l.push(`       … y ${lista.length - max} más (ver qa/informe.md)`);
  }
  return l;
}
