/**
 * Consentimiento de cookies: clave, versión y reglas en un solo sitio.
 *
 * Se guarda en localStorage("cookie-consent") un JSON { v, analytics, ads, ts }.
 * Si cambia VERSION_CONSENTIMIENTO, las elecciones anteriores dejan de valer y se
 * vuelve a preguntar. La clave y la versión se mantienen (cookie-consent, v:1) para
 * no volver a preguntar a quien ya eligió en las webs publicadas.
 */

export const CLAVE_CONSENTIMIENTO = "cookie-consent";
export const VERSION_CONSENTIMIENTO = 1;

export interface Eleccion {
  v: number;
  analytics: boolean;
  ads: boolean;
  /** Fecha de la elección (ISO), como prueba del consentimiento. */
  ts: string;
}

export interface Almacen {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
}

type Estado = "granted" | "denied";
export interface EstadosConsentMode {
  analytics_storage: Estado;
  ad_storage: Estado;
  ad_user_data: Estado;
  ad_personalization: Estado;
}

/** Consent Mode v2 por defecto: todo denegado hasta que la persona elija. */
export const CONSENT_MODE_POR_DEFECTO = {
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  analytics_storage: "denied",
  wait_for_update: 500,
} as const;

/** Elección guardada y vigente, o null (no hay, está corrupta o es de otra versión). */
export function leerEleccion(almacen: Almacen | null | undefined): Eleccion | null {
  try {
    const raw: unknown = JSON.parse(almacen?.getItem(CLAVE_CONSENTIMIENTO) ?? "null");
    if (!raw || typeof raw !== "object") return null;
    const e = raw as Partial<Eleccion>;
    if (e.v !== VERSION_CONSENTIMIENTO) return null;
    return { v: e.v, analytics: e.analytics === true, ads: e.ads === true, ts: String(e.ts ?? "") };
  } catch {
    return null;
  }
}

export function crearEleccion(analytics: boolean, ads: boolean, ahora: Date = new Date()): Eleccion {
  return { v: VERSION_CONSENTIMIENTO, analytics, ads, ts: ahora.toISOString() };
}

/** Guarda la elección. Devuelve false si el navegador no deja (modo privado, cuota…). */
export function guardarEleccion(almacen: Almacen | null | undefined, e: Eleccion): boolean {
  try {
    almacen?.setItem(CLAVE_CONSENTIMIENTO, JSON.stringify(e));
    return Boolean(almacen);
  } catch {
    return false;
  }
}

export function estadosConsentMode(e: Pick<Eleccion, "analytics" | "ads">): EstadosConsentMode {
  const a: Estado = e.analytics ? "granted" : "denied";
  const p: Estado = e.ads ? "granted" : "denied";
  return { analytics_storage: a, ad_storage: p, ad_user_data: p, ad_personalization: p };
}

/** GTM solo se descarga con permiso de analítica o de publicidad. */
export const hayPermiso = (e: Pick<Eleccion, "analytics" | "ads"> | null) => Boolean(e && (e.analytics || e.ads));
