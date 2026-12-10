import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defineSite, parsearBrief, tx, validarBrief } from "../src/brief/schema.mjs";
import { ogLocale } from "../src/lib/i18n.ts";
import { ejemplo } from "./ayuda.ts";

describe("esquema del brief", () => {
  it("el brief de ejemplo es válido y rellena los valores por defecto", () => {
    const r = validarBrief(ejemplo());
    assert.ok(r.ok, r.ok ? "" : r.errores.join("\n"));
    assert.equal(r.brief.brand.shape.borders, "hairline");
    assert.equal(r.brief.seo.title_separator, " | ");
    assert.equal(r.brief.integrations.gtm_id, null);
  });

  it("quita la barra final del dominio", () => {
    const b = ejemplo();
    b.business.domain = "https://ejemplo.test/";
    assert.equal(parsearBrief(b).business.domain, "https://ejemplo.test");
  });

  it("da errores legibles con la ruta del campo", () => {
    const b = ejemplo();
    b.business.contact.email = "no-es-un-email";
    b.brand.colors.primary = "rojo";
    const r = validarBrief(b);
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.ok(r.errores.some((e) => e.startsWith("· business.contact.email:")));
    assert.ok(r.errores.some((e) => e.startsWith("· brand.colors.primary:") && e.includes("#rrggbb")));
  });

  it("exige el inglés en los textos si la web publica en inglés", () => {
    const b = ejemplo();
    delete b.business.claim.en;
    const r = validarBrief(b);
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(r.errores.some((e) => e.includes("business.claim.en")));
    b.idiomas = ["es"];
    assert.ok(validarBrief(b).ok);
  });

  it("no deja enviar un tipo sensible por Web3Forms fuera de la demo", () => {
    const b = ejemplo();
    b.demo.enabled = false;
    const r = validarBrief(b);
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(r.errores.some((e) => e.includes("forms.kinds.preconsulta") && e.includes("Supabase".toLowerCase())));
    b.forms.provider = "supabase";
    b.forms.supabase = { url: "https://abc.supabase.co", anon_key: "clave-anonima-de-prueba", table: "solicitudes" };
    assert.ok(validarBrief(b).ok);
  });

  it("valida el ID de GTM y convierte el vacío en null", () => {
    const b = ejemplo();
    b.integrations.gtm_id = "";
    assert.equal(parsearBrief(b).integrations.gtm_id, null);
    b.integrations.gtm_id = "UA-123";
    assert.equal(validarBrief(b).ok, false);
    b.integrations.gtm_id = "GTM-ABC123";
    assert.equal(parsearBrief(b).integrations.gtm_id, "GTM-ABC123");
  });

  it("parsearBrief lanza un Error con todas las líneas", () => {
    assert.throws(() => parsearBrief({}, "brand/brief.json"), (e: Error) => e.message.startsWith("brand/brief.json no es válido:") && e.message.includes("· business"));
  });

  it("defineSite devuelve el brief validado con los datos propios de la web", () => {
    const site = defineSite(ejemplo(), { variante: "travertino" });
    assert.equal(site.business.name, "Brisa");
    assert.equal(site.variante, "travertino");
  });

  it("seo.og_locale cambia el og:locale de un idioma y valida el formato", () => {
    const b = ejemplo();
    assert.deepEqual(parsearBrief(b).seo.og_locale, {});
    assert.equal(ogLocale("en", parsearBrief(b).seo.og_locale), "en_US");
    b.seo = { ...b.seo, og_locale: { en: "en_GB" } };
    const og = parsearBrief(b).seo.og_locale;
    assert.equal(ogLocale("en", og), "en_GB");
    assert.equal(ogLocale("es", og), "es_ES");
    b.seo.og_locale = { en: "en-GB" };
    const r = validarBrief(b);
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(r.errores.some((e) => e.startsWith("· seo.og_locale.en:")));
  });

  it("tx usa el español como reserva", () => {
    assert.equal(tx({ es: "Hola" }, "en"), "Hola");
    assert.equal(tx({ es: "Hola", en: "Hello" }, "en"), "Hello");
  });
});
