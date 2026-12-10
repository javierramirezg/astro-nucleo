/** Utilidades de las pruebas: el brief de ejemplo, copiado para poder modificarlo. */
import fs from "node:fs";

export const ejemplo = (): Record<string, any> =>
  JSON.parse(fs.readFileSync(new URL("../brief.example.json", import.meta.url), "utf8"));
