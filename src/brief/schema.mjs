// @ts-check
/**
 * Esquema del brief (`brand/brief.json`): la entrada única de cada web.
 *
 * Se valida con zod (el de Astro, `astro/zod`) en dos momentos:
 *  - al cargar la configuración de Astro (integración `nucleo()`), para fallar pronto
 *    con un mensaje que se entienda;
 *  - en `defineSite()`, que da a `src/config/site.ts` el tipo exacto del brief.
 *
 * Es JavaScript con tipos JSDoc (y no TypeScript) porque Node no ejecuta `.ts` que
 * vivan dentro de `node_modules`, y este archivo se carga antes que Vite.
 * Los tipos públicos están en `schema.d.mts`, generado con `pnpm tipos`.
 *
 * Convenciones:
 *  - `name` es el nombre comercial ("Brisa"); `legal_name`, la razón social.
 *  - Los textos visibles van en `{ es, en }`. `en` solo es obligatorio si la web
 *    declara el inglés en `idiomas`.
 */
import { z } from "astro/zod";

/** Idiomas que el núcleo sabe publicar. El primero de `idiomas` es el de por defecto. */
export const IDIOMAS = /** @type {const} */ (["es", "en"]);

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const HORA = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** Texto traducible. */
const texto = z.object({
  es: z.string().trim().min(1),
  en: z.string().trim().min(1).optional(),
});

/** Lista de textos traducible (p. ej. indicaciones de cómo llegar). */
const textos = z.object({
  es: z.array(z.string().trim().min(1)),
  en: z.array(z.string().trim().min(1)).optional(),
});

const color = z.string().regex(HEX, "Color no válido: usa #rrggbb o #rgb.");
const urlOVacia = z.union([z.url(), z.literal("")]);

const dia = z.enum(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]);

const horario = z.array(
  z.object({
    days: z.array(dia).min(1),
    opens: z.string().regex(HORA, "Hora no válida: usa HH:MM."),
    closes: z.string().regex(HORA, "Hora no válida: usa HH:MM."),
  }),
);

const ubicacion = z.object({
  label: texto.optional(),
  street: z.string().min(1),
  postal_code: z.string().min(1),
  city: z.string().min(1),
  region: z.string().min(1),
  /** Código ISO 3166-1 de dos letras. */
  country: z.string().length(2).default("ES"),
  neighbourhood: texto.optional(),
  geo: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
  maps_url: z.url().optional(),
  transport: textos.optional(),
  /** Horario propio de esta ubicación. Si falta, se usa `business.hours`. */
  hours: horario.optional(),
});

const fuente = z.object({
  family: z.string().min(1),
  provider: z.enum(["google", "fontshare", "bunny", "fontsource"]).default("google"),
  weights: z.array(z.union([z.number(), z.string()])).min(1).default([400, 700]),
  styles: z.array(z.enum(["normal", "italic"])).min(1).default(["normal"]),
  subsets: z.array(z.string()).min(1).default(["latin"]),
  fallbacks: z.array(z.string()).min(1).default(["sans-serif"]),
});

const business = z.object({
  /** Nombre comercial: el que ve la gente. */
  name: z.string().trim().min(1),
  /** Razón social (aviso legal, schema.org `legalName`). */
  legal_name: z.string().trim().min(1),
  /** Otro nombre por el que se conoce el negocio ("Burger Point · Smash de barrio"): schema.org `alternateName`. */
  alternate_name: z.string().trim().min(1).optional(),
  /** Dominio de producción con protocolo y sin barra final. */
  domain: z
    .url({ protocol: /^https?$/ })
    .transform((u) => u.replace(/\/+$/, "")),
  /** Tipo schema.org: LocalBusiness, MedicalClinic, Restaurant, ProfessionalService… */
  schema_type: z
    .string()
    .regex(/^[A-Z][A-Za-z]+$/, "Tipo schema.org no válido (p. ej. LocalBusiness).")
    .default("LocalBusiness"),
  /**
   * Fragmento del @id del negocio en el JSON-LD (https://dominio/#<schema_id>).
   * Una web que ya publicaba otro @id (p. ej. "clinica") lo conserva aquí.
   */
  schema_id: z
    .string()
    .regex(/^[a-z][a-z0-9-]*$/, "schema_id no válido (minúsculas, números y -).")
    .default("negocio"),
  sector: texto,
  claim: texto,
  description: texto,
  price_range: z.string().optional(),
  founded: z.string().optional(),
  contact: z.object({
    email: z.email("Email no válido."),
    phone: z.string().min(6),
    phone_display: z.string().optional(),
    /** Solo dígitos con prefijo de país, para wa.me. */
    whatsapp: z
      .string()
      .regex(/^\d{8,15}$/, "WhatsApp: solo dígitos con prefijo, p. ej. 34600000000.")
      .optional(),
    booking_url: z.url().optional(),
  }),
  locations: z.array(ubicacion).default([]),
  hours: horario.default([]),
  /** Nota de horario ("Con cita previa", "Cerrado en agosto"…). */
  hours_note: texto.optional(),
  legal: z.object({
    /** Sociedad titular, tal como figura en el aviso legal. */
    company: z.string().min(1),
    tax_id: z.string().min(1),
    registry: texto.optional(),
    /** Datos legales propios del sector (registro sanitario, colegiación…). */
    extra: z.record(z.string(), z.string()).default({}),
  }),
  social: z.record(z.string(), urlOVacia).default({}),
});

const brand = z.object({
  colors: z.object({
    primary: color,
    secondary: color.optional(),
    neutral_tint: color.nullable().optional(),
    overrides: z
      .object({
        light: z.record(z.string(), color).default({}),
        dark: z.record(z.string(), color).default({}),
      })
      .prefault({}),
  }),
  fonts: z.object({
    headings: fuente,
    body: fuente,
    scale: z
      .object({
        base: z.number().min(12).max(24).default(16),
        ratio: z.number().min(1).max(2).default(1.2),
        display_ratio: z.number().min(1).max(2).optional(),
      })
      .prefault({}),
  }),
  shape: z
    .object({
      radius: z.enum(["sharp", "soft", "rounded", "pill"]).default("soft"),
      density: z.enum(["compact", "comfortable", "airy"]).default("comfortable"),
      container: z.string().default("1320px"),
      borders: z.enum(["none", "hairline", "strong"]).default("hairline"),
      elevation: z.enum(["flat", "soft", "lifted"]).default("soft"),
      contrast: z.enum(["gentle", "normal", "high"]).default("normal"),
    })
    .prefault({}),
  motion: z
    .object({
      intensity: z.enum(["none", "subtle", "expressive"]).default("subtle"),
      duration: z.number().int().min(0).max(2000).default(200),
      easing: z.string().default("cubic-bezier(0.22, 1, 0.36, 1)"),
    })
    .prefault({}),
  /** "class": tokens oscuros bajo `.dark`; "auto": además, según el sistema; "none": solo claro. */
  dark_mode: z.enum(["none", "class", "auto"]).default("class"),
  /** Color de la barra del navegador en móvil. Si falta, el primario. */
  theme_color: color.optional(),
  /** Rutas (desde la raíz de la web) a los archivos del cliente. Sin ellas se generan marcadores. */
  assets: z
    .object({
      logo: z.string().optional(),
      favicon: z.string().optional(),
      og_image: z.string().optional(),
    })
    .prefault({}),
});

const seo = z
  .object({
    /** false = web no indexable (preproducción): robots.txt bloquea y todas las páginas llevan noindex. */
    index: z.boolean().default(true),
    /** Separador entre el título de la página y el nombre comercial. */
    title_separator: z.string().default(" | "),
    /** Rutas que pueden llevar noindex en producción (además de la 404). */
    noindex_permitido: z.array(z.string().startsWith("/")).default([]),
    /** Rutas que no van al sitemap (además de la 404). */
    excluir_sitemap: z.array(z.string().startsWith("/")).default([]),
    keywords: z.array(z.string()).default([]),
    /**
     * og:locale de cada idioma si no vale el del núcleo (es_ES, en_US): p. ej. { "en": "en_GB" }
     * para una web escrita en inglés británico.
     */
    og_locale: z
      .partialRecord(z.enum(IDIOMAS), z.string().regex(/^[a-z]{2}_[A-Z]{2}$/, "og:locale no válido (p. ej. en_GB)."))
      .default({}),
  })
  .prefault({});

const integrations = z
  .object({
    /** ID de Google Tag Manager. Vacío o null = no se carga nada. */
    gtm_id: z
      .union([z.string().regex(/^GTM-[A-Z0-9]+$/, "ID de GTM no válido (GTM-XXXXXXX)."), z.literal(""), z.null()])
      .default(null)
      .transform((v) => v || null),
  })
  .prefault({});

const forms = z
  .object({
    /** "web3forms": demo y formularios sin datos sensibles · "supabase": proyecto en región UE · "none". */
    provider: z.enum(["web3forms", "supabase", "none"]).default("none"),
    /** Clave pública por diseño (se usa desde el navegador). PUBLIC_WEB3FORMS_KEY la sobrescribe. */
    web3forms_key: z.string().default(""),
    supabase: z
      .object({
        url: urlOVacia.default(""),
        /** Clave anónima (pública) con RLS que solo permite INSERT. */
        anon_key: z.string().default(""),
        table: z.string().regex(/^[a-z_][a-z0-9_]*$/).default("solicitudes"),
      })
      .prefault({}),
    /** Tipos de formulario de la web. `sensible`: datos de categoría especial (salud…). */
    kinds: z
      .record(
        z.string().regex(/^[a-z][a-z0-9_-]*$/, "Nombre de tipo no válido (minúsculas, números, - y _)."),
        z.object({ subject: texto, sensible: z.boolean().default(false) }),
      )
      .default({}),
  })
  .prefault({});

const demo = z
  .object({
    enabled: z.boolean().default(false),
    agency: z.string().default("MiWebPymes"),
    agency_url: z.url().default("https://miwebpymes.com"),
  })
  .prefault({});

const host = z
  .string()
  .regex(/^(?:https:\/\/)?(?:\*\.)?[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?$/i, "Host no válido (p. ej. https://widget.ejemplo.com).");

const csp = z
  .object({
    /** Orígenes extra que la web necesita (widgets, mapas, vídeo…). */
    extra_hosts: z.array(host).default([]),
    /** Dónde enviar los informes de la CSP (report-only). */
    report_uri: z.url().optional(),
  })
  .prefault({});

export const briefSchema = z
  .object({
    version: z.literal(1).default(1),
    idiomas: z.array(z.enum(IDIOMAS)).min(1).default(["es"]),
    business,
    brand,
    seo,
    integrations,
    forms,
    demo,
    csp,
    /** Bloque libre de cada plantilla (especialidades, carta, reservas…). */
    sector: z.record(z.string(), z.unknown()).default({}),
  })
  .superRefine((b, ctx) => {
    if (new Set(b.idiomas).size !== b.idiomas.length) {
      ctx.addIssue({ code: "custom", path: ["idiomas"], message: "Hay idiomas repetidos." });
    }
    // Cada texto traducible tiene que estar en todos los idiomas publicados.
    const faltan = b.idiomas.filter((l) => l !== "es");
    if (faltan.length) {
      /** @param {unknown} v @param {(string|number)[]} ruta */
      const recorrer = (v, ruta) => {
        if (!v || typeof v !== "object") return;
        if (ruta[0] === "sector") return;
        const o = /** @type {Record<string, unknown>} */ (v);
        if (!Array.isArray(v) && "es" in o && Object.keys(o).every((k) => k === "es" || k === "en")) {
          for (const l of faltan)
            if (o[l] == null) ctx.addIssue({ code: "custom", path: [...ruta, l], message: `Falta el texto en "${l}".` });
          return;
        }
        for (const [k, hijo] of Object.entries(o)) recorrer(hijo, [...ruta, Array.isArray(v) ? Number(k) : k]);
      };
      recorrer(b, []);
    }
    const f = b.forms;
    if (f.provider === "supabase" && !b.demo.enabled && (!f.supabase.url || !f.supabase.anon_key)) {
      ctx.addIssue({ code: "custom", path: ["forms", "supabase"], message: "Con provider \"supabase\" hacen falta url y anon_key." });
    }
    // Regla de datos sensibles: nunca a un proveedor fuera de la UE. En la demo se simulan.
    if (f.provider === "web3forms" && !b.demo.enabled) {
      for (const [k, v] of Object.entries(f.kinds))
        if (v.sensible)
          ctx.addIssue({
            code: "custom",
            path: ["forms", "kinds", k],
            message: `El tipo "${k}" es sensible y Web3Forms está fuera de la UE: usa provider "supabase" (proyecto en región UE).`,
          });
    }
  });

/** @typedef {z.input<typeof briefSchema>} BriefEntrada  Brief tal como se escribe en brief.json. */
/** @typedef {z.output<typeof briefSchema>} Brief  Brief validado y con valores por defecto. */
/** @typedef {(typeof IDIOMAS)[number]} Lang */
/** @typedef {z.output<typeof texto>} Texto */
/** @typedef {z.output<typeof horario>} Horario */

/**
 * Mensajes de error legibles, uno por línea: `· business.contact.email: …`.
 * @param {z.ZodError} error
 */
export function formatearErrores(error) {
  return error.issues.map((i) => `· ${i.path.length ? i.path.join(".") : "(raíz)"}: ${i.message}`);
}

/**
 * Valida sin lanzar.
 * @param {unknown} datos
 * @returns {{ ok: true, brief: Brief } | { ok: false, errores: string[] }}
 */
export function validarBrief(datos) {
  const r = briefSchema.safeParse(datos, { error: z.locales.es().localeError });
  return r.success ? { ok: true, brief: r.data } : { ok: false, errores: formatearErrores(r.error) };
}

/**
 * Valida y devuelve el brief; si no es válido lanza un Error con todos los fallos.
 * @param {unknown} datos
 * @param {string} [origen] De dónde viene (para el mensaje).
 * @returns {Brief}
 */
export function parsearBrief(datos, origen = "brand/brief.json") {
  const r = validarBrief(datos);
  if (r.ok) return r.brief;
  throw new Error(`${origen} no es válido:\n${r.errores.join("\n")}`);
}

/**
 * Adaptador tipado para `src/config/site.ts`:
 *
 *   import brief from "../../brand/brief.json";
 *   export const site = defineSite(brief, { themeVariant: "travertino" });
 *
 * Devuelve el brief validado más los datos propios de la web (`extra`).
 * @template {Record<string, unknown>} [E={}]
 * @param {unknown} datos
 * @param {E} [extra]
 * @returns {Brief & E}
 */
export function defineSite(datos, extra) {
  return /** @type {Brief & E} */ ({ ...parsearBrief(datos), ...(extra ?? {}) });
}

/**
 * Texto en el idioma pedido, con el español como reserva.
 * @param {{ es: string, en?: string }} t
 * @param {Lang} lang
 */
export const tx = (t, lang) => t[lang] ?? t.es;

/**
 * Color de la barra del navegador.
 * @param {Brief} b
 */
export const colorTema = (b) => b.brand.theme_color ?? b.brand.colors.primary;
