// @ts-check
/**
 * Paso `redirecciones` de `nucleo qa`, solo en local: revisa `redirecciones.json` contra dist/.
 *  - el destino interno de cada entrada existe en dist/;
 *  - no hay cadenas (A → B → C: mejor A → C) ni bucles;
 *  - no hay orígenes repetidos;
 *  - aviso si el origen sigue existiendo como página (en Vercel la redirección gana y la página queda inaccesible).
 */

/** @typedef {import("../vercel.mjs").Redireccion} Redireccion */

/** "/a/b/?x#y" → "/a/b" (sin consulta, fragmento ni barra final) */
/** @param {string} r */
export const clave = (r) => (r.split(/[?#]/)[0] ?? "").replace(/\/+$/, "") || "/";

/** @param {string} r */
const esPatron = (r) => /[:*()]/.test(r);

/**
 * @param {Redireccion[]} lista normalizada con `normalizarRedirecciones`
 * @param {(ruta: string) => boolean} existe ¿existe la ruta en dist/?
 * @param {string} [dominio] dominio de producción (un destino absoluto a él cuenta como interno)
 * @returns {{ errores: string[], avisos: string[] }}
 */
export function revisarRedirecciones(lista, existe, dominio = "") {
  /** @type {string[]} */
  const errores = [];
  /** @type {string[]} */
  const avisos = [];
  /** @type {Map<string, string>} origen → destino interno */
  const mapa = new Map();

  for (const r of lista) {
    const origen = clave(r.source);
    let destino = r.destination;
    if (dominio && destino.startsWith(dominio)) destino = destino.slice(dominio.length) || "/";
    if (mapa.has(origen)) errores.push(`${r.source}: origen repetido`);
    const externo = !destino.startsWith("/"); // destino en otro dominio: no es cosa de esta web
    if (esPatron(r.source) || (!externo && esPatron(destino))) {
      avisos.push(`${r.source} → ${r.destination}: tiene parámetros o comodines; no se comprueba el destino`);
      continue;
    }
    if (externo) continue;
    mapa.set(origen, destino);
    if (clave(destino) === origen) errores.push(`${r.source} → ${r.destination}: bucle (redirige a sí misma)`);
    else if (!existe(destino)) errores.push(`${r.source} → ${r.destination}: el destino no existe en dist/`);
    if (existe(r.source) && clave(r.source) !== "/") avisos.push(`${r.source}: la página sigue existiendo en dist/ y quedará tapada por la redirección`);
  }

  // Cadenas y bucles.
  for (const [origen, destino] of mapa) {
    const visto = [origen];
    let actual = clave(destino);
    while (mapa.has(actual) && actual !== origen && !visto.includes(actual)) {
      visto.push(actual);
      actual = clave(mapa.get(actual) ?? "");
    }
    if (visto.length === 1 && actual !== origen) continue;
    if (actual === origen || visto.includes(actual)) {
      if (actual === origen && visto.length > 1) errores.push(`bucle de redirecciones: ${[...visto, actual].join(" → ")}`);
    } else errores.push(`cadena de redirecciones: ${[...visto, actual].join(" → ")} (redirige ${origen} directamente a ${actual})`);
  }
  return { errores: [...new Set(errores)], avisos };
}
