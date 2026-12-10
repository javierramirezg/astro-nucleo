/**
 * Horario legible a partir del horario del brief:
 *  - `filasHorario`: filas [días, tramos] («Martes a jueves», «13:00–16:30 · 20:00–23:30»);
 *    los tramos con los mismos días (turno partido) van en la misma fila;
 *  - `textoHorario`: las mismas filas en una línea («Martes a jueves · 13:00–16:30 · 20:00–23:30»);
 *  - `diasSinHorario`: los días cerrados, para que la web los diga con su texto.
 */
import type { Horario, Lang } from "../brief/schema.mjs";

const ORDEN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
type Dia = (typeof ORDEN)[number];
const NOMBRES: Record<Lang, readonly string[]> = {
  es: ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"],
  en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
};
const UNION: Record<Lang, { a: string; y: string }> = { es: { a: "a", y: "y" }, en: { a: "to", y: "and" } };

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Agrupa días consecutivos: [mar, mié, jue] → «Martes a jueves»; [vie, sáb] → «Viernes y sábado»;
 * [lun, mié, vie] → «Lunes, miércoles y viernes».
 */
export function nombreDias(lista: readonly string[], lang: Lang): string {
  const idx = [...new Set(lista.map((d) => ORDEN.indexOf(d as Dia)))].filter((i) => i >= 0).sort((a, b) => a - b);
  const tramos: [number, number][] = [];
  for (const i of idx) {
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && i === ultimo[1] + 1) ultimo[1] = i;
    else tramos.push([i, i]);
  }
  const n = NOMBRES[lang];
  const { a, y } = UNION[lang];
  const partes = tramos.flatMap(([i, j]) => (i === j ? [n[i]!] : j === i + 1 ? [n[i]!, n[j]!] : [`${n[i]} ${a} ${n[j]}`]));
  const texto = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} ${y} ${partes[partes.length - 1]}` : (partes[0] ?? "");
  return mayuscula(texto);
}

/** Filas [días, tramos], en el orden del brief; los tramos con los mismos días se juntan. */
export function filasHorario(h: Horario, lang: Lang): [string, string][] {
  const grupos = new Map<string, { dias: readonly string[]; tramos: string[] }>();
  for (const x of h) {
    const clave = [...x.days].sort((a, b) => ORDEN.indexOf(a) - ORDEN.indexOf(b)).join(",");
    const g = grupos.get(clave) ?? { dias: x.days, tramos: [] };
    g.tramos.push(`${x.opens}–${x.closes}`);
    grupos.set(clave, g);
  }
  return [...grupos.values()].map((g) => [nombreDias(g.dias, lang), g.tramos.join(" · ")]);
}

export function textoHorario(h: Horario, lang: Lang): string[] {
  return filasHorario(h, lang).map(([dias, tramos]) => `${dias} · ${tramos}`);
}

/** Días de la semana sin ningún tramo (cerrados), de lunes a domingo. */
export function diasSinHorario(h: Horario): Dia[] {
  const abiertos = new Set<string>(h.flatMap((x) => x.days));
  return ORDEN.filter((d) => !abiertos.has(d));
}
