// Prueba de extremo a extremo de `nucleo qa`: rompe a propósito una copia del fixture
// (un @id inexistente en el JSON-LD, un enlace interno roto y un texto sin contraste)
// y comprueba que el QA falla en cada paso que tiene que detectarlo.
//
//   node test/qa-roto.e2e.mjs
//
// Usa `--rapido --sin-externos` (sin Lighthouse): axe en móvil basta para el contraste.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const nucleo = fileURLToPath(new URL("..", import.meta.url));
// Misma profundidad que fixture/: los enlaces relativos de node_modules (pnpm) siguen valiendo.
const copia = path.join(nucleo, ".qa-roto");
fs.rmSync(copia, { recursive: true, force: true });
fs.cpSync(path.join(nucleo, "fixture"), copia, {
  recursive: true,
  verbatimSymlinks: true,
  filter: (src) => !/[\\/](dist|\.astro|qa)$/.test(src),
});

try {
  const home = path.join(copia, "src/views/Home.astro");
  let s = fs.readFileSync(home, "utf8");
  const antes = s;
  s = s.replace(
    "schema={[faqNode(faqs)]}",
    'schema={[faqNode(faqs), { "@type": "Service", name: "Servicio roto", provider: { "@id": "https://fisio-brisa.example/#no-existe" } }]}',
  );
  s = s.replace(
    '<p class="mt-4 max-w-prose">',
    '<a href="/no-existe/">Enlace roto</a>\n  <p style="color:#d0d0d0">Texto sin contraste suficiente</p>\n  <p class="mt-4 max-w-prose">',
  );
  assert.notEqual(s, antes, "no se pudo modificar Home.astro");
  fs.writeFileSync(home, s);

  const r = spawnSync(process.execPath, [path.join(nucleo, "cli/nucleo.mjs"), "qa", "--rapido", "--sin-externos"], { cwd: copia, encoding: "utf8" });
  process.stdout.write(r.stdout);
  process.stderr.write(r.stderr);
  assert.equal(r.status, 1, "el QA tenía que fallar");

  const informe = JSON.parse(fs.readFileSync(path.join(copia, "qa/informe.json"), "utf8"));
  const paso = (id) => informe.pasos.find((p) => p.id === id);
  const tiene = (id, patron) => paso(id).errores.some((e) => patron.test(e));

  assert.equal(informe.resultado, "error");
  assert.ok(tiene("jsonld", /#no-existe/), "jsonld: tenía que detectar el @id inexistente");
  assert.ok(tiene("enlaces", /\/no-existe\//), "enlaces: tenía que detectar el enlace roto");
  assert.ok(tiene("verificar", /\/no-existe\//), "verificar: tenía que detectar el enlace roto");
  assert.ok(tiene("axe", /color-contrast/), "axe: tenía que detectar el contraste");
  assert.equal(paso("lighthouse").estado, "omitido");
  assert.ok(!fs.existsSync(path.join(copia, "qa/preview.pid")), "el servidor de vista previa tenía que quedar parado");
  assert.ok(informe.servidor?.pid, "el informe tenía que llevar el PID del servidor");
  assert.throws(() => process.kill(informe.servidor.pid, 0), "el proceso del servidor tenía que haber terminado");
  console.log("\n  ✓  El QA detecta el @id, el enlace y el contraste rotos.\n");
} finally {
  fs.rmSync(copia, { recursive: true, force: true });
}
