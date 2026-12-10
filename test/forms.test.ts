import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parsearBrief } from "../src/brief/schema.mjs";
import { atributosFormulario, configFormularios, destinoFormulario, FORM_ENDPOINT, sendForm, type ConfigFormularios } from "../src/lib/forms.ts";
import { ejemplo } from "./ayuda.ts";

const base = (cambios: Partial<ConfigFormularios> = {}): ConfigFormularios => ({ ...configFormularios(parsearBrief(ejemplo())), ...cambios });

/** fetch falso que registra las llamadas. */
function fetchFalso(respuesta: { ok: boolean; status?: number; json?: unknown } = { ok: true, json: { success: true } }) {
  const llamadas: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    llamadas.push({ url, init });
    return { ok: respuesta.ok, status: respuesta.status ?? 200, json: async () => respuesta.json ?? {} } as Response;
  }) as unknown as typeof fetch;
  return { f, llamadas };
}

const meta = { email: "ana@example.com", name: "Ana", lang: "es", page: "https://fisio-brisa.example/contacto/" };

describe("formularios · regla de datos sensibles", () => {
  it("un tipo sensible nunca va a Web3Forms: en la demo se simula", async () => {
    const cfg = base({ demo: true, web3formsKey: "clave-publica" });
    assert.deepEqual(destinoFormulario(cfg, "preconsulta"), { via: "simulado", motivo: "datos sensibles: nunca a Web3Forms (fuera de la UE)" });
    const { f, llamadas } = fetchFalso();
    assert.deepEqual(await sendForm(cfg, "preconsulta", { Salud: "dato" }, meta, f), { ok: true, simulated: true });
    assert.equal(llamadas.length, 0);
  });

  it("fuera de la demo, un tipo sensible con Web3Forms es un error de configuración", async () => {
    const cfg = base({ demo: false, web3formsKey: "clave-publica" });
    const { f, llamadas } = fetchFalso();
    assert.deepEqual(await sendForm(cfg, "preconsulta", {}, meta, f), { ok: false, error: "config" });
    assert.equal(llamadas.length, 0);
  });

  it("un tipo sensible sí va a Supabase", async () => {
    const cfg = base({ demo: false, provider: "supabase", supabase: { url: "https://abc.supabase.co", anonKey: "anon", table: "solicitudes" } });
    const { f, llamadas } = fetchFalso({ ok: true });
    assert.deepEqual(await sendForm(cfg, "preconsulta", { Motivo: "dolor" }, meta, f), { ok: true });
    assert.equal(llamadas[0]?.url, "https://abc.supabase.co/rest/v1/solicitudes");
    const cuerpo = JSON.parse(String(llamadas[0]?.init.body));
    assert.equal(cuerpo.tipo, "preconsulta");
    assert.deepEqual(cuerpo.datos, { Motivo: "dolor" });
  });

  it("sin JavaScript, el formulario sensible no lleva action (no hay POST directo a Web3Forms)", () => {
    const cfg = base({ demo: true, web3formsKey: "clave-publica" });
    assert.equal(atributosFormulario(cfg, "preconsulta", "es").action, undefined);
    const normal = atributosFormulario(cfg, "contacto", "es");
    assert.equal(normal.action, FORM_ENDPOINT);
    assert.equal(normal.ocultos.access_key, "clave-publica");
    assert.equal(normal.ocultos.subject, "Nuevo mensaje · Brisa");
  });
});

describe("formularios · envío", () => {
  it("un tipo normal va a Web3Forms con asunto, remitente y campos legibles", async () => {
    const cfg = base({ demo: false, web3formsKey: "clave-publica" });
    const { f, llamadas } = fetchFalso();
    assert.deepEqual(await sendForm(cfg, "contacto", { Mensaje: "Hola" }, { ...meta, lang: "en" }, f), { ok: true });
    assert.equal(llamadas[0]?.url, FORM_ENDPOINT);
    const cuerpo = JSON.parse(String(llamadas[0]?.init.body));
    assert.equal(cuerpo.subject, "New message · Brisa");
    assert.equal(cuerpo.from_name, "Brisa Fisioterapia, S.L. (ficticia)");
    assert.equal(cuerpo.Mensaje, "Hola");
  });

  it("sin clave: simula en la demo y falla en un cliente", async () => {
    assert.deepEqual(await sendForm(base({ demo: true, web3formsKey: "" }), "contacto", {}, meta, fetchFalso().f), { ok: true, simulated: true });
    assert.deepEqual(await sendForm(base({ demo: false, web3formsKey: "" }), "contacto", {}, meta, fetchFalso().f), { ok: false, error: "config" });
  });

  it("un tipo no declarado en el brief es un error", async () => {
    assert.deepEqual(await sendForm(base(), "desconocido", {}, meta, fetchFalso().f), { ok: false, error: "tipo" });
  });

  it("el honeypot se descarta en silencio", async () => {
    const { f, llamadas } = fetchFalso();
    assert.deepEqual(await sendForm(base({ web3formsKey: "k" }), "contacto", {}, { ...meta, botcheck: true }, f), { ok: true });
    assert.equal(llamadas.length, 0);
  });

  it("devuelve el error del proveedor y los fallos de red", async () => {
    const cfg = base({ demo: false, web3formsKey: "k" });
    assert.deepEqual(await sendForm(cfg, "contacto", {}, meta, fetchFalso({ ok: false, status: 400, json: { success: false, message: "Invalid key" } }).f), { ok: false, error: "Invalid key" });
    const roto = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    assert.deepEqual(await sendForm(cfg, "contacto", {}, meta, roto), { ok: false, error: "network" });
  });
});
