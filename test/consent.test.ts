import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CLAVE_CONSENTIMIENTO,
  VERSION_CONSENTIMIENTO,
  crearEleccion,
  estadosConsentMode,
  guardarEleccion,
  hayPermiso,
  leerEleccion,
  type Almacen,
} from "../src/lib/consent.ts";

const almacen = (inicial: Record<string, string> = {}): Almacen & { datos: Record<string, string> } => {
  const datos = { ...inicial };
  return { datos, getItem: (k) => datos[k] ?? null, setItem: (k, v) => void (datos[k] = v) };
};

describe("consentimiento", () => {
  it("mantiene la clave y la versión de las webs publicadas", () => {
    assert.equal(CLAVE_CONSENTIMIENTO, "cookie-consent");
    assert.equal(VERSION_CONSENTIMIENTO, 1);
  });

  it("guarda y lee la elección con el formato {v, analytics, ads, ts}", () => {
    const a = almacen();
    const e = crearEleccion(true, false, new Date("2026-12-10T10:00:00Z"));
    assert.ok(guardarEleccion(a, e));
    assert.deepEqual(JSON.parse(a.datos["cookie-consent"]!), { v: 1, analytics: true, ads: false, ts: "2026-12-10T10:00:00.000Z" });
    assert.deepEqual(leerEleccion(a), e);
  });

  it("lee las elecciones guardadas por el aviso anterior (clinica)", () => {
    const a = almacen({ "cookie-consent": JSON.stringify({ v: 1, analytics: false, ads: true, ts: "2026-11-01T00:00:00.000Z" }) });
    assert.deepEqual(leerEleccion(a), { v: 1, analytics: false, ads: true, ts: "2026-11-01T00:00:00.000Z" });
  });

  it("ignora otra versión, JSON roto o la ausencia de elección (vuelve a preguntar)", () => {
    assert.equal(leerEleccion(almacen({ "cookie-consent": JSON.stringify({ v: 0, analytics: true, ads: true }) })), null);
    assert.equal(leerEleccion(almacen({ "cookie-consent": "{roto" })), null);
    assert.equal(leerEleccion(almacen()), null);
    assert.equal(leerEleccion(null), null);
  });

  it("no rompe si el navegador no deja guardar", () => {
    const lleno: Almacen = { getItem: () => null, setItem: () => { throw new Error("QuotaExceeded"); } };
    assert.equal(guardarEleccion(lleno, crearEleccion(true, true)), false);
  });

  it("traduce la elección a Consent Mode v2", () => {
    assert.deepEqual(estadosConsentMode({ analytics: true, ads: false }), {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
    assert.equal(estadosConsentMode({ analytics: false, ads: true }).ad_user_data, "granted");
  });

  it("GTM solo con permiso de analítica o publicidad", () => {
    assert.equal(hayPermiso(null), false);
    assert.equal(hayPermiso({ analytics: false, ads: false }), false);
    assert.equal(hayPermiso({ analytics: true, ads: false }), true);
    assert.equal(hayPermiso({ analytics: false, ads: true }), true);
  });
});
