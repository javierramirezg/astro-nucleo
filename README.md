# @miwebpymes/nucleo

Núcleo compartido de las webs Astro de MiWebPymes. Reúne lo que tiene que llegar igual a todas las webs, para poder **actualizarlo en todas a la vez** sin rehacerlas:

- `<head>` SEO completo: title, description, canonical, hreflang con `x-default`, Open Graph y Twitter;
- JSON-LD en un único `@graph` (negocio, web, página, migas, FAQ y artículo);
- aviso de cookies conforme a la AEPD y GTM con Consent Mode v2, que **solo se carga con permiso**;
- formularios (Web3Forms o Supabase) con la regla de datos sensibles;
- `robots.txt`, `llms.txt`, `llms-full.txt` y sitemap;
- motor de marca: tokens OKLCH en claro y oscuro, favicons, `og.jpg` y manifest;
- `vercel.json` con cabeceras y una CSP en modo report-only;
- verificación del HTML tras el build.

Cada web declara sus datos en **`brand/brief.json`** (negocio, marca, SEO, integraciones, formularios, legal y sector), que se valida con zod. El diseño (cabecera, pie, secciones) es de cada web: el núcleo no lo impone.

> Repositorio **público**: aquí no hay datos de clientes, claves ni tokens. Los ejemplos (`brief.example.json`, `fixture/`) son ficticios.

## Uso en una web

### 1. Instalación

Requisitos: Node 24 y pnpm 10.

```jsonc
// package.json
{
  "engines": { "node": "24.x" },
  "dependencies": {
    "@miwebpymes/nucleo": "github:javierramirezg/astro-nucleo#v1.1.0",
    "astro": "7.4.14",
    "tailwindcss": "4.3.5",
    "@tailwindcss/vite": "4.3.5"
  },
  "devDependencies": { "@astrojs/check": "0.9.12", "typescript": "6.0.3" },
  "scripts": {
    "dev": "astro dev",
    "marca": "nucleo marca",
    "vercel": "nucleo vercel",
    "check": "astro check && nucleo marca --check && nucleo vercel --check",
    "build": "astro build",
    "verificar": "nucleo verificar --strict"
  }
}
```

```yaml
# pnpm-workspace.yaml
onlyBuiltDependencies:
  - esbuild
  - sharp
minimumReleaseAge: 4320 # no instalar versiones con menos de 3 días
```

### 2. `astro.config.mjs`

```js
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import nucleo from "@miwebpymes/nucleo";

export default defineConfig({
  integrations: [nucleo({ llms: "./src/llms.ts" })],
  vite: { plugins: [tailwindcss()] },
});
```

La integración lee y valida `brand/brief.json`. Si algo falla, el build se para con un error legible, por ejemplo `· business.contact.email: Email no válido.`. Además:

- fija `site`, `trailingSlash: "always"`, `build` (formato `directory` y CSS en línea), `compressHTML: true`, `i18n` y las fuentes;
- añade el sitemap, que excluye la 404 y las rutas de `seo.excluir_sitemap` y `seo.noindex_permitido`;
- inyecta `/robots.txt`, `/llms.txt` y `/llms-full.txt`.

Opciones:

- `brief`: el objeto o la ruta al brief; por defecto, `brand/brief.json`.
- `llms`: el módulo con las secciones de `llms.txt`.
- `sitemapFiltro`: un filtro extra para el sitemap.
- `sitemapHreflang`: añade al sitemap las alternativas de idioma. Solo si las traducciones tienen la misma ruta con el prefijo del idioma (`/blog/x/` ↔ `/en/blog/x/`), porque el sitemap las empareja por la ruta. Por defecto no: el hreflang ya va en el HTML de cada página.

### 3. `brand/brief.json`

Copia `brief.example.json` y rellénalo:

- **Textos visibles:** van en `{ "es": "…", "en": "…" }`. El inglés solo es obligatorio si `idiomas` lo incluye. El primer idioma de la lista es el de por defecto y va sin prefijo en la URL.
- **Nombres:** `business.name` es el **nombre comercial** (schema.org `name`). `business.legal_name` es la **razón social** (`legalName`). `business.alternate_name`, opcional, es otro nombre por el que se conoce el negocio («Burger Point · Smash de barrio»): va como `alternateName` en el negocio y en la web.
- **`business.schema_id`:** el fragmento del `@id` del negocio en el JSON-LD (`https://dominio/#negocio` por defecto). Una web que ya publicaba otro (`#clinica`) lo conserva aquí.
- **`seo.og_locale`:** el `og:locale` de un idioma si no vale el del núcleo (`es_ES`, `en_US`), p. ej. `{ "en": "en_GB" }` para una web en inglés británico.
- **Formularios:** `forms.kinds` declara los tipos de formulario de la web, cada uno con su `subject` y su `sensible`.
- **`sector`:** bloque libre de cada plantilla, para especialidades, carta, reservas…

### 4. `src/config/site.ts`: el adaptador tipado

```ts
import { defineSite } from "@miwebpymes/nucleo/brief";
import brief from "../../brand/brief.json";

export const site = defineSite(brief, {
  rutas: { contacto: { es: "/contacto/", en: "/en/contact/" } }, // datos propios de la web
});
```

### 5. Estilos y layout

```css
/* src/styles/global.css */
@import "tailwindcss";
@import "./marca.css"; /* generado por `nucleo marca` */
```

`nucleo marca` genera `src/styles/marca.css` con tokens semánticos en `@theme` (OKLCH):

- **Superficies:** `surface`, `surface-raised`, `surface-sunken` y `surface-inverse`.
- **Texto:** `on-surface`, `on-surface-strong`, `on-surface-muted`, `on-inverse`, `on-brand` y `on-accent`.
- **Marca y acento:** `brand`, `brand-hover`, `brand-subtle` y `brand-ink`, y la misma serie para `accent`.
- **Bordes:** `line`, `line-strong` y `ring`.
- **Estados:** `success`, `warning`, `danger` e `info`, cada uno con `-subtle`, `-ink` y `on-*`.
- **Otros:** radios, sombras, escala tipográfica (`text-h1`…`text-h6`) y fuentes (`font-heading` y `font-body`).

El modo oscuro cambia los mismos tokens bajo `.dark`. Con `brand.dark_mode: "auto"` también sigue la preferencia del sistema.

El layout de la web envuelve `BaseNucleo`:

```astro
---
import "../styles/global.css";
import BaseNucleo, { type Props } from "@miwebpymes/nucleo/components/BaseNucleo.astro";
import Header from "../components/Header.astro";
import Footer from "../components/Footer.astro";
const props = Astro.props as Props;
---
<BaseNucleo {...props} urlCookies="/cookies/" negocioExtra={{ medicalSpecialty: ["Dermatologic"] }}>
  <Header slot="cabecera" lang={props.lang} />
  <slot />
  <Footer slot="pie" lang={props.lang} />  <!-- con un <button data-cookie-prefs> -->
</BaseNucleo>
```

Las props de `BaseNucleo` son:

- **Página:** `lang`, `title` (se le añade « | Nombre» si no lo lleva), `description` y `alternates` (las rutas en cada idioma).
- **Imagen para compartir:** `image` (importada o ruta; por defecto `/og.jpg`) e `imageAlt`.
- **Metadatos:** `ogType`, `noindex`, `schema` (nodos de la página), `pageType` y `negocioExtra` (lo que el sector añade al nodo del negocio).
- **Otras:** `urlCookies`, `clasesCookies` (clases que sustituyen a las del aviso de cookies: `panel`, `titulo`, `texto`, `enlace`, `opciones`, `boton` y `configurar`), `clasesSaltar` (las del enlace «Saltar al contenido», que está oculto hasta recibir el foco), `viewport` (el contenido de la meta viewport; p. ej. con `, viewport-fit=cover` si la web usa `env(safe-area-inset-*)`), `htmlClass` y `class`.

Tiene tres slots: `head`, `cabecera` y `pie`. El contenido va en el slot por defecto, dentro de `<main id="contenido">`.

Otros componentes:

- `SeoHead`, `JsonLd`, `Analytics` y `CookieConsent`, por si una web monta su propio `<head>`;
- `forms/Field` y `forms/FormMessages`.

Todos usan solo tokens semánticos y aceptan `class`. `CookieConsent` acepta además `clases`, para darle la forma de la web (esquinas, botones, tipografía) sin perder los tokens de color.

### 6. Librerías

| Módulo | Qué da |
|---|---|
| `@miwebpymes/nucleo/lib/schema` | `negocioNode(lang, extra)`, `websiteNode`, `breadcrumbNode`, `faqNode` y `articleNode`, ya atados al brief |
| `@miwebpymes/nucleo/lib/forms` | `sendForm`, `destinoFormulario`, `atributosFormulario`, `configFormularios` y `PATRON_TELEFONO` |
| `@miwebpymes/nucleo/lib/consent` | Clave (`cookie-consent`) y versión (`1`) del consentimiento, y su lectura y escritura |
| `@miwebpymes/nucleo/lib/llms` | Tipos `ModuloLlms` y `SeccionLlms` para `src/llms.ts` |
| `@miwebpymes/nucleo/lib/formMessages` | Mensajes de validación en es y en |
| `@miwebpymes/nucleo/lib/horario` | `filasHorario` (filas [días, tramos], con los turnos partidos juntos), `textoHorario`, `nombreDias` y `diasSinHorario` |
| `@miwebpymes/nucleo/lib/i18n`, `…/lib/url` | `LOCALES`, `ogLocale`, `prefijo`, `abs` y `conBarra` |
| `@miwebpymes/nucleo/client/forms` | `initForms()`: validación, pasos, envío y `generate_lead`. Admite `data-preselect="param"` y `data-min-hoy` |

**Regla de formularios:** un tipo `sensible` (datos de salud u otros de categoría especial) **nunca va a Web3Forms**, que está fuera de la UE:

- **En la demo**, el envío se simula.
- **En una web de cliente**, el esquema del brief obliga a usar `provider: "supabase"`, con un proyecto en región UE.
- **Sin JavaScript**, un formulario sensible no lleva `action` (ver `atributosFormulario`).

La clave de Web3Forms es pública por diseño. Se puede sobrescribir con `PUBLIC_WEB3FORMS_KEY`.

### 7. `src/llms.ts`

```ts
import type { ModuloLlms } from "@miwebpymes/nucleo/lib/llms";
export const secciones: ModuloLlms["secciones"] = async (lang) => [
  { titulo: "Servicios", enlaces: [{ titulo: "Fisioterapia deportiva", url: "/deportiva/", descripcion: "…" }] },
];
export const completo: ModuloLlms["completo"] = async (lang) => "## Servicios\n\n…";
```

El núcleo escribe la cabecera, los datos clave (qué es, dirección, horario, contacto e idiomas) y la sección `Optional`.

### 8. Comandos

| Comando | Qué hace |
|---|---|
| `nucleo marca` | Genera desde el brief `src/styles/marca.css`, `public/favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `og.jpg` y `site.webmanifest`. Usa el logo, favicon u OG del cliente si están en `brand.assets`. |
| `nucleo marca --check` | Falla si algo de lo generado falta o está desfasado. |
| `nucleo vercel [--check]` | Genera `vercel.json` (ver abajo). |
| `nucleo verificar [--strict]` | Revisa `dist/` (ver abajo). Con `--strict`, sale con error si encuentra fallos. |

`nucleo vercel` genera `vercel.json` a partir de esta base:

- caché de `/_astro/` y de las imágenes;
- cabeceras de seguridad, sin `interest-cohort`;
- COOP `same-origin`;
- **CSP en report-only** con GTM, GA, Web3Forms, Supabase y `csp.extra_hosts`. Si existe `csp.report_uri`, se le añade;
- las redirecciones de `redirecciones.json`, con el formato `[{ "desde": "/viejo", "hacia": "/nuevo/" }]` (301 por defecto);
- al final, lo que haya en `vercel.local.json`: las listas se añaden y el resto se sustituye.

`nucleo verificar` revisa `dist/`:

- enlaces internos rotos, recursos que faltan y `alt`;
- title (menos de 60 caracteres) y description (menos de 155) presentes y **únicos**;
- canonical, JSON-LD y h1;
- **hreflang recíproco** y con autorreferencia;
- que no haya **`noindex` en producción**, salvo la 404 y `seo.noindex_permitido`;
- que `robots.txt` no bloquee todo el sitio;
- que `vercel.json` esté al día.

### 9. Renovate

```json
// renovate.json de la web
{ "extends": ["github>javierramirezg/astro-nucleo//renovate/preset"] }
```

Qué hace el preset:

- agrupa `astro`, `@astrojs/*`, Tailwind y el núcleo en un solo PR;
- solo actúa los lunes;
- espera 3 días desde la publicación (el núcleo no espera);
- fija las versiones exactas;
- nunca hace automerge.

El flujo es: PR de Renovate → vista previa de Vercel → OK de Javier.

## Publicar una versión

1. Cambios en `main`. La CI tiene que pasar: tipos, pruebas, y el fixture con su build y `verificar --strict`.
2. Sube `version` en `package.json` con [semver](https://semver.org/lang/es/):
   - **parche:** arreglos;
   - **menor:** algo nuevo y compatible;
   - **mayor:** algo que obliga a cambiar las webs.
3. Etiqueta y sube:

   ```sh
   git tag vX.Y.Z && git push --tags
   ```

4. Renovate abre el PR en cada web. Para hacerlo a mano en una web, cambia `#vX.Y.Z` en su `package.json` y ejecuta `pnpm install`.

## Qué entra en el núcleo y qué no

**Entra:**

- lo técnico que tiene que ser igual en todas las webs y que, si falla, falla en silencio: SEO, datos estructurados, consentimiento, analítica, formularios y su regla legal, rastreo, cabeceras, generación de marca y verificación;
- los tokens semánticos.

**No entra:**

- **El diseño:** cabecera, pie, secciones, tipografía concreta, textos de interfaz de la web, rutas y colecciones de contenido. Todo eso vive en la plantilla (`base`, `clinica`, `restaurante`), que se copia una vez y queda en la web.
- **Lo propio del sector:** especialidades, carta, reservas, `sectorExtra(lang)` del JSON-LD…
- **Datos de clientes, claves o tokens.**
- **El QA pesado** (`nucleo qa`: Lighthouse, axe, linkinator, validador de JSON-LD), que llegará en otra versión.

## Desarrollo del núcleo

```sh
nvm use 24
pnpm install
pnpm test            # node:test: marca, brief, formularios, consentimiento, llms, verificar y vercel
pnpm check           # TypeScript estricto
pnpm tipos           # regenera los .d.mts de integration.mjs y brief/schema.mjs
pnpm fixture:build && pnpm fixture:verificar
```

**Formato del código:**

- **TypeScript (`.ts` y `.astro`):** lo que procesa Vite (componentes, `lib/`, `client/` y rutas).
- **JavaScript con tipos JSDoc (`.mjs`):** lo que ejecuta Node directamente (la integración, el esquema del brief y el CLI). Node no ejecuta TypeScript dentro de `node_modules`, y Astro carga su configuración con Node.
- **JavaScript sin tipos:** el motor de marca (`marca/`), portado tal cual de AstroPremiumMax.

`fixture/` es una web mínima en es/en, con portada, página legal, una entrada de blog y un formulario. La CI la construye y la verifica de dos maneras: enlazada en el espacio de trabajo e **instalada como un paquete real** en `node_modules`.
