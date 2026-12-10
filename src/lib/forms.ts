/**
 * Envío de formularios con proveedor intercambiable, y la regla de datos sensibles.
 *
 *  - "web3forms": envía un email a la cuenta de la clave (https://web3forms.com).
 *    Está en EE. UU.: solo para formularios sin datos sensibles.
 *  - "supabase": inserta una fila en la tabla configurada (REST + clave anónima con
 *    RLS que solo permite INSERT). El proyecto tiene que estar en región UE.
 *  - "none": no envía nada (desarrollo).
 *
 * Regla (art. 9 RGPD): un tipo `sensible` (salud…) nunca va a Web3Forms. En la demo
 * se simula; en una web de cliente es un error de configuración (y el esquema del
 * brief ya lo impide).
 *
 * Este módulo no toca el DOM ni la configuración global: recibe la configuración
 * y `fetch`, para poder probarlo. El comportamiento en el navegador está en
 * `client/forms.ts`.
 */
import type { Brief, Lang, Texto } from "../brief/schema.mjs";

export type Proveedor = "web3forms" | "supabase" | "none";

export interface ConfigFormularios {
  provider: Proveedor;
  web3formsKey: string;
  supabase: { url: string; anonKey: string; table: string };
  kinds: Record<string, { subject: Texto; sensible: boolean }>;
  demo: boolean;
  /** Nombre comercial (asunto) y razón social (remitente). */
  nombre: string;
  nombreLegal: string;
}

export type FormResult = { ok: true; simulated?: boolean } | { ok: false; error: string };

export interface MetaEnvio {
  email?: string;
  name?: string;
  lang: string;
  page: string;
  /** Honeypot marcado: se descarta en silencio. */
  botcheck?: boolean;
}

export const FORM_ENDPOINT = "https://api.web3forms.com/submit";

/** Patrón de teléfono válido también con la bandera `v` de los navegadores actuales. */
export const PATRON_TELEFONO = "[+0-9 \\(\\)\\-]{9,20}";

/** Configuración de formularios a partir del brief (lo que puede llegar al navegador). */
export function configFormularios(brief: Brief): ConfigFormularios {
  const f = brief.forms;
  return {
    provider: f.provider,
    web3formsKey: f.web3forms_key,
    supabase: { url: f.supabase.url, anonKey: f.supabase.anon_key, table: f.supabase.table },
    kinds: f.kinds,
    demo: brief.demo.enabled,
    nombre: brief.business.name,
    nombreLegal: brief.business.legal_name,
  };
}

export type Destino =
  | { via: "web3forms" | "supabase" }
  | { via: "simulado"; motivo: string }
  | { via: "error"; error: "config" | "tipo" };

/** A dónde va un envío de este tipo con esta configuración. Aquí vive la regla. */
export function destinoFormulario(cfg: ConfigFormularios, kind: string): Destino {
  const tipo = cfg.kinds[kind];
  if (!tipo) return { via: "error", error: "tipo" };
  const simularOFallar = (motivo: string): Destino => (cfg.demo ? { via: "simulado", motivo } : { via: "error", error: "config" });

  switch (cfg.provider) {
    case "web3forms":
      if (tipo.sensible) return simularOFallar("datos sensibles: nunca a Web3Forms (fuera de la UE)");
      if (!cfg.web3formsKey) return simularOFallar("falta la clave de Web3Forms");
      return { via: "web3forms" };
    case "supabase":
      if (!cfg.supabase.url || !cfg.supabase.anonKey) return simularOFallar("falta la configuración de Supabase");
      return { via: "supabase" };
    default:
      return { via: "simulado", motivo: "sin proveedor" };
  }
}

const asunto = (cfg: ConfigFormularios, kind: string, lang: string) => {
  const s = cfg.kinds[kind]?.subject;
  const t = s ? (s[lang as Lang] ?? s.es) : kind;
  return `${t} · ${cfg.nombre}`;
};

/**
 * Envía un formulario.
 * @param fields Campos legibles { "Nombre": "Ana", … } (las etiquetas visibles).
 */
export async function sendForm(
  cfg: ConfigFormularios,
  kind: string,
  fields: Record<string, string>,
  meta: MetaEnvio,
  fetchImpl: typeof fetch = fetch,
): Promise<FormResult> {
  if (meta.botcheck) return { ok: true };

  const destino = destinoFormulario(cfg, kind);
  if (destino.via === "error") return { ok: false, error: destino.error };
  if (destino.via === "simulado") {
    console.info(`[forms] Envío simulado (${destino.motivo}):`, kind);
    return { ok: true, simulated: true };
  }

  try {
    if (destino.via === "web3forms") {
      const res = await fetchImpl(FORM_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          access_key: cfg.web3formsKey,
          subject: asunto(cfg, kind, meta.lang),
          from_name: cfg.nombreLegal,
          replyto: meta.email,
          name: meta.name,
          email: meta.email,
          ...fields,
          Idioma: meta.lang,
          Página: meta.page,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean; message?: string };
      return res.ok && json.success ? { ok: true } : { ok: false, error: json.message || `http-${res.status}` };
    }

    const { url, anonKey, table } = cfg.supabase;
    const res = await fetchImpl(`${url.replace(/\/+$/, "")}/rest/v1/${table}`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ tipo: kind, email: meta.email ?? null, nombre: meta.name ?? null, idioma: meta.lang, pagina: meta.page, datos: fields }),
    });
    return res.ok ? { ok: true } : { ok: false, error: `http-${res.status}` };
  } catch {
    return { ok: false, error: "network" };
  }
}

/**
 * Atributos del <form> para que funcione sin JavaScript (POST directo a Web3Forms).
 * Un tipo sensible no lleva `action`: sin JS no se envía, para no saltarse la regla.
 */
export function atributosFormulario(cfg: ConfigFormularios, kind: string, lang: string) {
  const destino = destinoFormulario(cfg, kind);
  if (destino.via !== "web3forms") return { action: undefined, ocultos: {} as Record<string, string> };
  return {
    action: FORM_ENDPOINT,
    ocultos: { access_key: cfg.web3formsKey, subject: asunto(cfg, kind, lang) } as Record<string, string>,
  };
}
