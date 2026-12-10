/** URLs absolutas y barras finales (todas las webs usan trailingSlash: "always"). */

/** Ruta → URL absoluta en el dominio de producción. */
export const abs = (ruta: string, dominio: string) => new URL(ruta, `${dominio.replace(/\/+$/, "")}/`).href;

/** Añade la barra final a una ruta de página (no a archivos con extensión). */
export function conBarra(ruta: string) {
  const [camino = "", resto = ""] = ruta.split(/(?=[?#])/);
  if (camino.endsWith("/") || /\.[a-z0-9]+$/i.test(camino)) return ruta;
  return `${camino}/${resto}`;
}
