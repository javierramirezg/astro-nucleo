// @ts-check
/**
 * Validación propia del JSON-LD de cada página (paso `jsonld` de `nucleo qa`).
 *
 * Por qué propia y no el validador de Adobe (structured-data-validator): ese validador no resuelve
 * las referencias `{ "@id": … }` de un `@graph` (que es como el núcleo escribe todo el
 * JSON-LD), no tiene reglas para LocalBusiness, Article ni FAQPage, y necesita
 * descargar el vocabulario de schema.org en cada ejecución. Aquí se comprueba, sin red:
 *  - que cada bloque <script type="application/ld+json"> se pueda parsear y use schema.org;
 *  - que cada nodo del grafo tenga tipo (`@type`);
 *  - que cada referencia `{ "@id": X }` apunte a un nodo definido en la misma página o, si se
 *    pasa `idsSitio`, en otra página de la web (p. ej. el `hasMenu` de un restaurante que apunta
 *    al nodo de la carta, que vive en /carta/);
 *  - los campos obligatorios de Google (error) y los recomendados (aviso) de los tipos usados.
 */

/** @typedef {Record<string, any>} Nodo */
/** @typedef {{ errores: string[], avisos: string[], tipos: string[], ids: string[] }} ResultadoJsonLd */

/** Subtipos de LocalBusiness que usan (o pueden usar) las plantillas. */
const NEGOCIOS_LOCALES = new Set([
  "LocalBusiness", "MedicalBusiness", "MedicalClinic", "Dentist", "Physician", "Optician", "Pharmacy",
  "Restaurant", "FoodEstablishment", "CafeOrCoffeeShop", "BarOrPub", "Bakery", "FastFoodRestaurant", "IceCreamShop", "Winery", "Brewery",
  "Store", "ClothingStore", "Florist", "HomeAndConstructionBusiness", "Electrician", "Plumber", "HousePainter", "RoofingContractor", "GeneralContractor",
  "ProfessionalService", "LegalService", "Attorney", "Notary", "AccountingService", "FinancialService", "InsuranceAgency", "RealEstateAgent",
  "HealthAndBeautyBusiness", "BeautySalon", "HairSalon", "DaySpa", "NailSalon", "TattooParlor", "ExerciseGym", "SportsActivityLocation",
  "AutoRepair", "AutomotiveBusiness", "LodgingBusiness", "Hotel", "Hostel", "BedAndBreakfast", "TravelAgency", "ChildCare", "VeterinaryCare",
  "EntertainmentBusiness", "EmploymentAgency", "AnimalShelter", "Library", "SelfStorage", "DryCleaningOrLaundry", "EmergencyService",
]);
/** Propiedades que delatan que un nodo describe a una persona aunque su tipo sea de negocio (Physician). */
const PROPIAS_DE_PERSONA = ["givenName", "familyName", "jobTitle", "worksFor", "honorificPrefix"];
const ARTICULOS = new Set(["Article", "BlogPosting", "NewsArticle", "TechArticle", "Report", "ScholarlyArticle", "SocialMediaPosting"]);

/**
 * Reglas de Google Search por tipo: `obligatorios` (sin ellos no hay resultado enriquecido → error)
 * y `recomendados` (aviso). Cada entrada es un campo o una lista de alternativas ("a|b").
 * Fuente: developers.google.com/search/docs/appearance/structured-data.
 * @type {Record<string, { obligatorios?: string[], recomendados?: string[] }>}
 */
export const REGLAS = {
  LocalBusiness: { obligatorios: ["name", "address"], recomendados: ["telephone", "url", "image", "openingHoursSpecification|openingHours", "geo"] },
  Organization: { recomendados: ["name", "url"] },
  WebSite: { recomendados: ["name", "url"] },
  WebPage: { recomendados: ["name", "url"] },
  Article: { recomendados: ["headline", "image", "datePublished", "author"] },
  BreadcrumbList: { obligatorios: ["itemListElement"] },
  FAQPage: { obligatorios: ["mainEntity"] },
  Question: { obligatorios: ["name", "acceptedAnswer"] },
  Answer: { obligatorios: ["text"] },
  Product: { obligatorios: ["name", "offers|review|aggregateRating"] },
  Offer: { obligatorios: ["price|priceSpecification"], recomendados: ["priceCurrency|priceSpecification"] },
  AggregateRating: { obligatorios: ["ratingValue", "ratingCount|reviewCount"] },
  Review: { obligatorios: ["author", "reviewRating"] },
  Rating: { obligatorios: ["ratingValue"] },
  Event: { obligatorios: ["name", "startDate", "location"], recomendados: ["endDate", "image", "description"] },
  Recipe: { obligatorios: ["name", "image"] },
  JobPosting: { obligatorios: ["title", "description", "datePosted", "hiringOrganization", "jobLocation|jobLocationType"] },
  VideoObject: { obligatorios: ["name", "thumbnailUrl", "uploadDate"] },
  Person: { obligatorios: ["name"] },
  PostalAddress: { recomendados: ["streetAddress", "addressLocality", "postalCode", "addressCountry"] },
};

/**
 * Clave de reglas para un tipo de schema.org.
 * @param {string} tipo
 */
export function familia(tipo) {
  if (NEGOCIOS_LOCALES.has(tipo) || /(Business|Store|Restaurant|Clinic)$/.test(tipo)) return "LocalBusiness";
  if (ARTICULOS.has(tipo)) return "Article";
  if (/WebPage$|Page$/.test(tipo) && tipo !== "FAQPage") return "WebPage";
  if (/Event$/.test(tipo)) return "Event";
  if (tipo === "Corporation" || tipo === "NGO" || tipo === "EducationalOrganization") return "Organization";
  return tipo;
}

/**
 * Bloques JSON-LD de un HTML.
 * @param {string} html
 * @returns {{ texto: string, datos?: unknown, error?: string }[]}
 */
export function extraerJsonLd(html) {
  const bloques = [];
  for (const m of html.matchAll(/<script\b[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    const texto = (m[1] ?? "").trim();
    try {
      bloques.push({ texto, datos: JSON.parse(texto) });
    } catch (e) {
      bloques.push({ texto, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return bloques;
}

/** @param {unknown} v */
const esObjeto = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
/** @param {Nodo} o */
const esReferencia = (o) => typeof o["@id"] === "string" && Object.keys(o).every((k) => k === "@id");
/** @param {Nodo} o */
const tiposDe = (o) => (Array.isArray(o["@type"]) ? o["@type"] : o["@type"] != null ? [o["@type"]] : []).map(String);
/** @param {unknown} v */
const vacio = (v) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

/**
 * Recorre todos los objetos (con su ruta legible).
 * @param {unknown} v
 * @param {string} ruta
 * @param {(o: Nodo, ruta: string, ancestros: string[]) => void} fn
 * @param {string[]} [ancestros] familias de los nodos que lo contienen
 */
function recorrer(v, ruta, fn, ancestros = []) {
  if (Array.isArray(v)) v.forEach((x, i) => recorrer(x, `${ruta}[${i}]`, fn, ancestros));
  else if (esObjeto(v)) {
    const o = /** @type {Nodo} */ (v);
    fn(o, ruta, ancestros);
    const dentro = [...ancestros, ...tiposDe(o).map(familia)];
    for (const [k, x] of Object.entries(o)) if (!k.startsWith("@")) recorrer(x, `${ruta}.${k}`, fn, dentro);
  }
}

/**
 * Tipos que solo dan resultado enriquecido dentro de otro: fuera de él, lo que falte es aviso.
 * @type {Record<string, string[]>}
 */
const SOLO_DENTRO_DE = {
  Offer: ["Product", "Event"],
  AggregateRating: ["Product", "LocalBusiness", "Recipe", "Event", "Organization"],
  Review: ["Product", "LocalBusiness", "Recipe", "Event", "Organization"],
  Rating: ["Review", "Product", "LocalBusiness"],
};

/**
 * Valida el JSON-LD de una página.
 * @param {string} html
 * @param {{ idsSitio?: Set<string> }} [opciones] `idsSitio`: los @id definidos en cualquier página de la web
 * @returns {ResultadoJsonLd}
 */
export function validarJsonLd(html, { idsSitio } = {}) {
  /** @type {string[]} */
  const errores = [];
  /** @type {string[]} */
  const avisos = [];
  /** @type {Set<string>} */
  const tipos = new Set();
  /** @type {Map<string, Nodo>} */
  const definidos = new Map();
  /** @type {{ id: string, ruta: string }[]} */
  const referencias = [];
  /** @type {{ nodo: Nodo, ruta: string, ancestros: string[] }[]} */
  const nodos = [];

  const bloques = extraerJsonLd(html);
  bloques.forEach((b, i) => {
    const donde = bloques.length > 1 ? `bloque ${i + 1}` : "JSON-LD";
    if (b.error) {
      errores.push(`${donde}: no se puede parsear (${b.error})`);
      return;
    }
    const raices = Array.isArray(b.datos) ? b.datos : [b.datos];
    raices.forEach((raiz, j) => {
      if (!esObjeto(raiz)) {
        errores.push(`${donde}: la raíz no es un objeto`);
        return;
      }
      const r = /** @type {Nodo} */ (raiz);
      const ctx = JSON.stringify(r["@context"] ?? "");
      if (!/https?:\/\/schema\.org\/?/.test(ctx)) errores.push(`${donde}: @context no es https://schema.org`);
      const graph = r["@graph"];
      const enGrafo = Array.isArray(graph) ? graph : [r];
      enGrafo.forEach((n, k) => {
        const ruta = Array.isArray(graph) ? `@graph[${k}]` : raices.length > 1 ? `[${j}]` : "raíz";
        if (!esObjeto(n) || !tiposDe(/** @type {Nodo} */ (n)).length) errores.push(`${donde} ${ruta}: nodo sin @type`);
        recorrer(n, ruta, (o, rr, ancestros) => {
          if (esReferencia(o)) referencias.push({ id: o["@id"], ruta: rr });
          else {
            if (typeof o["@id"] === "string") {
              const previo = definidos.get(o["@id"]);
              if (previo && JSON.stringify(tiposDe(previo)) !== JSON.stringify(tiposDe(o)))
                avisos.push(`@id ${o["@id"]} definido dos veces con tipos distintos`);
              definidos.set(o["@id"], { ...(previo ?? {}), ...o });
            }
            if (tiposDe(o).length) nodos.push({ nodo: o, ruta: rr, ancestros });
          }
        });
      });
    });
  });

  // ── Referencias @id ──
  for (const { id, ruta } of referencias)
    if (!definidos.has(id) && !idsSitio?.has(id))
      errores.push(`${ruta}: referencia a un @id que no existe ${idsSitio ? "en la web" : "en la página"}: ${id}`);

  /**
   * Valor de un campo; si es una referencia, el nodo al que apunta.
   * @param {Nodo} o
   * @param {string} campo
   */
  const valor = (o, campo) => {
    const v = o[campo];
    return esObjeto(v) && esReferencia(v) ? (definidos.get(v["@id"]) ?? v) : v;
  };

  // ── Campos de Google ──
  for (const { nodo, ruta, ancestros } of nodos) {
    const familias = new Set(tiposDe(nodo).map(familia));
    // Un «Physician» o similar que describe a una persona (autor, miembro del equipo) no es el negocio:
    // se revisa como Person. Y un negocio anidado (p. ej. el `worksFor` de alguien) solo avisa.
    if (familias.has("LocalBusiness") && PROPIAS_DE_PERSONA.some((k) => !vacio(nodo[k]))) {
      familias.delete("LocalBusiness");
      familias.add("Person");
    }
    const anidado = ancestros.length > 0;
    for (const t of tiposDe(nodo)) tipos.add(t);
    const nombre = tiposDe(nodo).join("/");
    for (const f of familias) {
      const regla = REGLAS[f];
      if (!regla) continue;
      // Una Offer suelta (fuera de un Product) no es un resultado enriquecido: lo que falte es aviso.
      const dentro = SOLO_DENTRO_DE[f];
      const enProducto = f === "LocalBusiness" ? !anidado : !dentro || ancestros.some((a) => dentro.includes(a));
      for (const campo of regla.obligatorios ?? []) {
        if (campo.split("|").every((c) => vacio(valor(nodo, c))))
          (enProducto ? errores : avisos).push(`${ruta} (${nombre}): falta "${campo.replace(/\|/g, '" o "')}", obligatorio para Google`);
      }
      if (f === "LocalBusiness" && anidado) continue;
      for (const campo of regla.recomendados ?? []) {
        if (campo.split("|").every((c) => vacio(valor(nodo, c)))) avisos.push(`${ruta} (${nombre}): falta "${campo.replace(/\|/g, '" o "')}", recomendado por Google`);
      }
    }

    // Migas: posición, nombre y destino (salvo el último).
    if (familias.has("BreadcrumbList")) {
      const lista = valor(nodo, "itemListElement");
      const items = Array.isArray(lista) ? lista : lista ? [lista] : [];
      items.forEach((it, i) => {
        const li = esObjeto(it) && esReferencia(it) ? (definidos.get(it["@id"]) ?? it) : it;
        if (!esObjeto(li)) return;
        const destino = li.item;
        const nombreItem = li.name ?? (esObjeto(destino) ? destino.name : undefined);
        if (vacio(li.position)) errores.push(`${ruta}.itemListElement[${i}]: falta "position"`);
        if (vacio(nombreItem)) errores.push(`${ruta}.itemListElement[${i}]: falta "name"`);
        if (vacio(destino) && i < items.length - 1) errores.push(`${ruta}.itemListElement[${i}]: falta "item" (solo el último puede ir sin él)`);
      });
    }

    // Autor de un artículo o reseña: con nombre.
    if (familias.has("Article") || familias.has("Review")) {
      const autores = [valor(nodo, "author")].flat().filter(Boolean);
      for (const a of autores) {
        const au = esObjeto(a) && esReferencia(a) ? definidos.get(a["@id"]) : a;
        if (esObjeto(au) && vacio(au.name)) avisos.push(`${ruta} (${nombre}): el autor no tiene "name"`);
      }
    }
  }

  return { errores, avisos, tipos: [...tipos].sort(), ids: [...definidos.keys()] };
}
