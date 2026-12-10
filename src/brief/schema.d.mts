/** @typedef {z.input<typeof briefSchema>} BriefEntrada  Brief tal como se escribe en brief.json. */
/** @typedef {z.output<typeof briefSchema>} Brief  Brief validado y con valores por defecto. */
/** @typedef {(typeof IDIOMAS)[number]} Lang */
/** @typedef {z.output<typeof texto>} Texto */
/** @typedef {z.output<typeof horario>} Horario */
/**
 * Mensajes de error legibles, uno por línea: `· business.contact.email: …`.
 * @param {z.ZodError} error
 */
export function formatearErrores(error: z.ZodError): string[];
/**
 * Valida sin lanzar.
 * @param {unknown} datos
 * @returns {{ ok: true, brief: Brief } | { ok: false, errores: string[] }}
 */
export function validarBrief(datos: unknown): {
    ok: true;
    brief: Brief;
} | {
    ok: false;
    errores: string[];
};
/**
 * Valida y devuelve el brief; si no es válido lanza un Error con todos los fallos.
 * @param {unknown} datos
 * @param {string} [origen] De dónde viene (para el mensaje).
 * @returns {Brief}
 */
export function parsearBrief(datos: unknown, origen?: string): Brief;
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
export function defineSite<E extends Record<string, unknown> = {}>(datos: unknown, extra?: E): Brief & E;
/** Idiomas que el núcleo sabe publicar. El primero de `idiomas` es el de por defecto. */
export const IDIOMAS: readonly ["es", "en"];
export const briefSchema: z.ZodObject<{
    version: z.ZodDefault<z.ZodLiteral<1>>;
    idiomas: z.ZodDefault<z.ZodArray<z.ZodEnum<{
        es: "es";
        en: "en";
    }>>>;
    business: z.ZodObject<{
        name: z.ZodString;
        legal_name: z.ZodString;
        alternate_name: z.ZodOptional<z.ZodString>;
        domain: z.ZodPipe<z.ZodURL, z.ZodTransform<string, string>>;
        schema_type: z.ZodDefault<z.ZodString>;
        schema_id: z.ZodDefault<z.ZodString>;
        sector: z.ZodObject<{
            es: z.ZodString;
            en: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>;
        claim: z.ZodObject<{
            es: z.ZodString;
            en: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>;
        description: z.ZodObject<{
            es: z.ZodString;
            en: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>;
        price_range: z.ZodOptional<z.ZodString>;
        founded: z.ZodOptional<z.ZodString>;
        contact: z.ZodObject<{
            email: z.ZodEmail;
            phone: z.ZodString;
            phone_display: z.ZodOptional<z.ZodString>;
            whatsapp: z.ZodOptional<z.ZodString>;
            booking_url: z.ZodOptional<z.ZodURL>;
        }, z.core.$strip>;
        locations: z.ZodDefault<z.ZodArray<z.ZodObject<{
            label: z.ZodOptional<z.ZodObject<{
                es: z.ZodString;
                en: z.ZodOptional<z.ZodString>;
            }, z.core.$strip>>;
            street: z.ZodString;
            postal_code: z.ZodString;
            city: z.ZodString;
            region: z.ZodString;
            country: z.ZodDefault<z.ZodString>;
            neighbourhood: z.ZodOptional<z.ZodObject<{
                es: z.ZodString;
                en: z.ZodOptional<z.ZodString>;
            }, z.core.$strip>>;
            geo: z.ZodOptional<z.ZodObject<{
                lat: z.ZodNumber;
                lng: z.ZodNumber;
            }, z.core.$strip>>;
            maps_url: z.ZodOptional<z.ZodURL>;
            transport: z.ZodOptional<z.ZodObject<{
                es: z.ZodArray<z.ZodString>;
                en: z.ZodOptional<z.ZodArray<z.ZodString>>;
            }, z.core.$strip>>;
            hours: z.ZodOptional<z.ZodArray<z.ZodObject<{
                days: z.ZodArray<z.ZodEnum<{
                    Monday: "Monday";
                    Tuesday: "Tuesday";
                    Wednesday: "Wednesday";
                    Thursday: "Thursday";
                    Friday: "Friday";
                    Saturday: "Saturday";
                    Sunday: "Sunday";
                }>>;
                opens: z.ZodString;
                closes: z.ZodString;
            }, z.core.$strip>>>;
        }, z.core.$strip>>>;
        hours: z.ZodDefault<z.ZodArray<z.ZodObject<{
            days: z.ZodArray<z.ZodEnum<{
                Monday: "Monday";
                Tuesday: "Tuesday";
                Wednesday: "Wednesday";
                Thursday: "Thursday";
                Friday: "Friday";
                Saturday: "Saturday";
                Sunday: "Sunday";
            }>>;
            opens: z.ZodString;
            closes: z.ZodString;
        }, z.core.$strip>>>;
        hours_note: z.ZodOptional<z.ZodObject<{
            es: z.ZodString;
            en: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
        legal: z.ZodObject<{
            company: z.ZodString;
            tax_id: z.ZodString;
            registry: z.ZodOptional<z.ZodObject<{
                es: z.ZodString;
                en: z.ZodOptional<z.ZodString>;
            }, z.core.$strip>>;
            extra: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
        }, z.core.$strip>;
        social: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodURL, z.ZodLiteral<"">]>>>;
    }, z.core.$strip>;
    brand: z.ZodObject<{
        colors: z.ZodObject<{
            primary: z.ZodString;
            secondary: z.ZodOptional<z.ZodString>;
            neutral_tint: z.ZodOptional<z.ZodNullable<z.ZodString>>;
            overrides: z.ZodPrefault<z.ZodObject<{
                light: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
                dark: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
            }, z.core.$strip>>;
        }, z.core.$strip>;
        fonts: z.ZodObject<{
            headings: z.ZodObject<{
                family: z.ZodString;
                provider: z.ZodDefault<z.ZodEnum<{
                    google: "google";
                    fontshare: "fontshare";
                    bunny: "bunny";
                    fontsource: "fontsource";
                }>>;
                weights: z.ZodDefault<z.ZodArray<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>>;
                styles: z.ZodDefault<z.ZodArray<z.ZodEnum<{
                    normal: "normal";
                    italic: "italic";
                }>>>;
                subsets: z.ZodDefault<z.ZodArray<z.ZodString>>;
                fallbacks: z.ZodDefault<z.ZodArray<z.ZodString>>;
            }, z.core.$strip>;
            body: z.ZodObject<{
                family: z.ZodString;
                provider: z.ZodDefault<z.ZodEnum<{
                    google: "google";
                    fontshare: "fontshare";
                    bunny: "bunny";
                    fontsource: "fontsource";
                }>>;
                weights: z.ZodDefault<z.ZodArray<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>>;
                styles: z.ZodDefault<z.ZodArray<z.ZodEnum<{
                    normal: "normal";
                    italic: "italic";
                }>>>;
                subsets: z.ZodDefault<z.ZodArray<z.ZodString>>;
                fallbacks: z.ZodDefault<z.ZodArray<z.ZodString>>;
            }, z.core.$strip>;
            scale: z.ZodPrefault<z.ZodObject<{
                base: z.ZodDefault<z.ZodNumber>;
                ratio: z.ZodDefault<z.ZodNumber>;
                display_ratio: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strip>>;
        }, z.core.$strip>;
        shape: z.ZodPrefault<z.ZodObject<{
            radius: z.ZodDefault<z.ZodEnum<{
                sharp: "sharp";
                soft: "soft";
                rounded: "rounded";
                pill: "pill";
            }>>;
            density: z.ZodDefault<z.ZodEnum<{
                compact: "compact";
                comfortable: "comfortable";
                airy: "airy";
            }>>;
            container: z.ZodDefault<z.ZodString>;
            borders: z.ZodDefault<z.ZodEnum<{
                none: "none";
                hairline: "hairline";
                strong: "strong";
            }>>;
            elevation: z.ZodDefault<z.ZodEnum<{
                flat: "flat";
                soft: "soft";
                lifted: "lifted";
            }>>;
            contrast: z.ZodDefault<z.ZodEnum<{
                normal: "normal";
                gentle: "gentle";
                high: "high";
            }>>;
        }, z.core.$strip>>;
        motion: z.ZodPrefault<z.ZodObject<{
            intensity: z.ZodDefault<z.ZodEnum<{
                none: "none";
                subtle: "subtle";
                expressive: "expressive";
            }>>;
            duration: z.ZodDefault<z.ZodNumber>;
            easing: z.ZodDefault<z.ZodString>;
        }, z.core.$strip>>;
        dark_mode: z.ZodDefault<z.ZodEnum<{
            none: "none";
            class: "class";
            auto: "auto";
        }>>;
        theme_color: z.ZodOptional<z.ZodString>;
        assets: z.ZodPrefault<z.ZodObject<{
            logo: z.ZodOptional<z.ZodString>;
            favicon: z.ZodOptional<z.ZodString>;
            og_image: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
    }, z.core.$strip>;
    seo: z.ZodPrefault<z.ZodObject<{
        index: z.ZodDefault<z.ZodBoolean>;
        title_separator: z.ZodDefault<z.ZodString>;
        noindex_permitido: z.ZodDefault<z.ZodArray<z.ZodString>>;
        excluir_sitemap: z.ZodDefault<z.ZodArray<z.ZodString>>;
        keywords: z.ZodDefault<z.ZodArray<z.ZodString>>;
        og_locale: z.ZodDefault<z.ZodRecord<z.ZodEnum<{
            es: "es";
            en: "en";
        }> & z.core.$partial, z.ZodString>>;
    }, z.core.$strip>>;
    integrations: z.ZodPrefault<z.ZodObject<{
        gtm_id: z.ZodPipe<z.ZodDefault<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">, z.ZodNull]>>, z.ZodTransform<string | null, string | null>>;
    }, z.core.$strip>>;
    forms: z.ZodPrefault<z.ZodObject<{
        provider: z.ZodDefault<z.ZodEnum<{
            none: "none";
            web3forms: "web3forms";
            supabase: "supabase";
        }>>;
        web3forms_key: z.ZodDefault<z.ZodString>;
        supabase: z.ZodPrefault<z.ZodObject<{
            url: z.ZodDefault<z.ZodUnion<readonly [z.ZodURL, z.ZodLiteral<"">]>>;
            anon_key: z.ZodDefault<z.ZodString>;
            table: z.ZodDefault<z.ZodString>;
        }, z.core.$strip>>;
        kinds: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodObject<{
            subject: z.ZodObject<{
                es: z.ZodString;
                en: z.ZodOptional<z.ZodString>;
            }, z.core.$strip>;
            sensible: z.ZodDefault<z.ZodBoolean>;
        }, z.core.$strip>>>;
    }, z.core.$strip>>;
    demo: z.ZodPrefault<z.ZodObject<{
        enabled: z.ZodDefault<z.ZodBoolean>;
        agency: z.ZodDefault<z.ZodString>;
        agency_url: z.ZodDefault<z.ZodURL>;
    }, z.core.$strip>>;
    csp: z.ZodPrefault<z.ZodObject<{
        extra_hosts: z.ZodDefault<z.ZodArray<z.ZodString>>;
        report_uri: z.ZodOptional<z.ZodURL>;
    }, z.core.$strip>>;
    sector: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, z.core.$strip>;
export function tx(t: {
    es: string;
    en?: string;
}, lang: Lang): string;
export function colorTema(b: Brief): string;
/**
 * Brief tal como se escribe en brief.json.
 */
export type BriefEntrada = z.input<typeof briefSchema>;
/**
 * Brief validado y con valores por defecto.
 */
export type Brief = z.output<typeof briefSchema>;
export type Lang = (typeof IDIOMAS)[number];
export type Texto = z.output<typeof texto>;
export type Horario = z.output<typeof horario>;
import { z } from "astro/zod";
/** Texto traducible. */
declare const texto: z.ZodObject<{
    es: z.ZodString;
    en: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
declare const horario: z.ZodArray<z.ZodObject<{
    days: z.ZodArray<z.ZodEnum<{
        Monday: "Monday";
        Tuesday: "Tuesday";
        Wednesday: "Wednesday";
        Thursday: "Thursday";
        Friday: "Friday";
        Saturday: "Saturday";
        Sunday: "Sunday";
    }>>;
    opens: z.ZodString;
    closes: z.ZodString;
}, z.core.$strip>>;
export {};
