/** Horario legible ("Lunes a jueves · 09:00–20:00") a partir del horario del brief. */
import type { Horario, Lang } from "../brief/schema.mjs";

const ORDEN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
const NOMBRES: Record<Lang, readonly string[]> = {
  es: ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"],
  en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
};
const A: Record<Lang, string> = { es: "a", en: "to" };

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Agrupa días consecutivos: [lun, mar, mié] → "lunes a miércoles". */
function dias(lista: readonly string[], lang: Lang): string {
  const idx = [...new Set(lista.map((d) => ORDEN.indexOf(d as (typeof ORDEN)[number])))].filter((i) => i >= 0).sort((a, b) => a - b);
  const tramos: [number, number][] = [];
  for (const i of idx) {
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && i === ultimo[1] + 1) ultimo[1] = i;
    else tramos.push([i, i]);
  }
  const n = NOMBRES[lang];
  return tramos
    .map(([a, b]) => (a === b ? n[a] : b === a + 1 ? `${n[a]}, ${n[b]}` : `${n[a]} ${A[lang]} ${n[b]}`))
    .join(", ");
}

export function textoHorario(h: Horario, lang: Lang): string[] {
  return h.map((x) => `${mayuscula(dias(x.days, lang))} · ${x.opens}–${x.closes}`);
}
