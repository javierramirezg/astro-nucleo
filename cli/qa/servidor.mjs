// @ts-check
/**
 * Servidor de dist/ para el QA: `astro preview --ignore-lock` en un puerto libre de 127.0.0.1.
 * Se arranca en su propio grupo de procesos, su PID se guarda en `qa/preview.pid` y se para
 * siempre por ese PID (también si el QA falla o se interrumpe con Ctrl+C).
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

/** Un puerto TCP libre en 127.0.0.1. */
export function puertoLibre() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const dir = s.address();
      const puerto = typeof dir === "object" && dir ? dir.port : 0;
      s.close(() => resolve(puerto));
    });
  });
}

/**
 * @typedef {object} Servidor
 * @property {string} base   "http://127.0.0.1:PUERTO"
 * @property {number} pid
 * @property {() => Promise<void>} parar
 */

/**
 * @param {string} raiz carpeta de la web
 * @param {string} carpetaQa donde se guardan preview.pid y preview.log
 * @returns {Promise<Servidor>}
 */
export async function arrancarPreview(raiz, carpetaQa) {
  const astro = path.join(raiz, "node_modules", ".bin", process.platform === "win32" ? "astro.cmd" : "astro");
  if (!fs.existsSync(astro)) throw new Error("no encuentro node_modules/.bin/astro: ¿falta pnpm install?");
  const puerto = await puertoLibre();
  const base = `http://127.0.0.1:${puerto}`;
  const log = fs.openSync(path.join(carpetaQa, "preview.log"), "w");
  const hijo = spawn(astro, ["preview", "--port", String(puerto), "--host", "127.0.0.1", "--ignore-lock"], {
    cwd: raiz,
    detached: true, // grupo propio: al pararlo se para también lo que haya lanzado
    stdio: ["ignore", log, log],
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
  });
  const pid = /** @type {number} */ (hijo.pid);
  const archivoPid = path.join(carpetaQa, "preview.pid");
  fs.writeFileSync(archivoPid, String(pid));

  let parado = false;
  const matar = (/** @type {NodeJS.Signals} */ senal) => {
    try {
      process.kill(-pid, senal);
    } catch {
      try {
        process.kill(pid, senal);
      } catch {
        /* ya no existe */
      }
    }
  };
  // Si el QA termina de golpe, el servidor no se queda vivo.
  const alSalir = () => !parado && matar("SIGKILL");
  process.on("exit", alSalir);

  const parar = async () => {
    if (parado) return;
    parado = true;
    process.off("exit", alSalir);
    if (hijo.exitCode === null && hijo.signalCode === null) {
      const fin = new Promise((r) => hijo.once("exit", r));
      matar("SIGTERM");
      const t = setTimeout(() => matar("SIGKILL"), 5000);
      await fin;
      clearTimeout(t);
    }
    fs.rmSync(archivoPid, { force: true });
    fs.closeSync(log);
  };

  // Espera a que responda (máx. 30 s).
  const limite = Date.now() + 30_000;
  for (;;) {
    if (hijo.exitCode !== null) {
      await parar();
      throw new Error(`astro preview terminó al arrancar (código ${hijo.exitCode}); ver qa/preview.log`);
    }
    try {
      const r = await fetch(`${base}/`, { signal: AbortSignal.timeout(2000) });
      if (r.status < 500) break;
    } catch {
      /* aún no escucha */
    }
    if (Date.now() > limite) {
      await parar();
      throw new Error("astro preview no respondió en 30 s; ver qa/preview.log");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return { base, pid, parar };
}
