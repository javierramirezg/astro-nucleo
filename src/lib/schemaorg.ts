/**
 * Datos estructurados schema.org, puros (reciben el brief): un único @graph por
 * página enlazado por @id. `schema.ts` los ata al brief de la web.
 *
 * `name` es el nombre comercial (lo que la gente busca) y `legalName` la razón
 * social, como pide schema.org. (Las plantillas antiguas lo tenían al revés.)
 */
import { tx, type Brief, type Lang } from "../brief/schema.mjs";
import { LOCALES } from "./i18n.ts";
import { abs } from "./url.ts";

export type Node = Record<string, unknown>;

export function crearSchema(brief: Brief) {
  const b = brief.business;
  const url = (ruta: string) => abs(ruta, b.domain);
  const ids = { negocio: url(`/#${b.schema_id}`), web: url("/#web"), logo: url("/#logo") };
  const inicio = (lang: Lang) => url(lang === brief.idiomas[0] ? "/" : `/${lang}/`);

  const direccion = (l: Brief["business"]["locations"][number]) => ({
    "@type": "PostalAddress",
    streetAddress: l.street,
    postalCode: l.postal_code,
    addressLocality: l.city,
    addressRegion: l.region,
    addressCountry: l.country,
  });

  const horario = (h: Brief["business"]["hours"]) =>
    h.map((x) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: x.days.map((d) => `https://schema.org/${d}`),
      opens: x.opens,
      closes: x.closes,
    }));

  /** Organización / negocio local. `extra` lo aporta el sector (medicalSpecialty, ReserveAction…). */
  function negocioNode(lang: Lang, extra: Node = {}): Node {
    const [principal, ...otras] = b.locations;
    const sameAs = Object.values(b.social).filter(Boolean);
    const horas = principal?.hours ?? b.hours;
    return {
      "@type": b.schema_type === "LocalBusiness" || b.schema_type === "Organization" ? b.schema_type : [b.schema_type, "LocalBusiness"],
      "@id": ids.negocio,
      name: b.name,
      ...(b.alternate_name ? { alternateName: b.alternate_name } : {}),
      legalName: b.legal_name,
      description: tx(b.description, lang),
      slogan: tx(b.claim, lang),
      url: inicio(lang),
      logo: { "@type": "ImageObject", "@id": ids.logo, url: url("/icon-512.png"), width: 512, height: 512 },
      image: url("/og.jpg"),
      telephone: b.contact.phone,
      email: b.contact.email,
      ...(b.price_range ? { priceRange: b.price_range } : {}),
      ...(b.founded ? { foundingDate: b.founded } : {}),
      ...(b.legal.tax_id ? { taxID: b.legal.tax_id } : {}),
      ...(principal
        ? {
            address: direccion(principal),
            ...(principal.geo ? { geo: { "@type": "GeoCoordinates", latitude: principal.geo.lat, longitude: principal.geo.lng } } : {}),
            ...(principal.maps_url ? { hasMap: principal.maps_url } : {}),
            areaServed: { "@type": "City", name: principal.city },
          }
        : {}),
      ...(horas.length ? { openingHoursSpecification: horario(horas) } : {}),
      ...(otras.length
        ? {
            department: otras.map((l, i) => ({
              "@type": b.schema_type,
              "@id": url(`/#sede-${i + 2}`),
              name: l.label ? `${b.name} · ${tx(l.label, lang)}` : `${b.name} · ${l.city}`,
              address: direccion(l),
              telephone: b.contact.phone,
              ...(l.hours?.length ? { openingHoursSpecification: horario(l.hours) } : {}),
            })),
          }
        : {}),
      availableLanguage: brief.idiomas.map((l) => LOCALES[l].label),
      ...(sameAs.length ? { sameAs } : {}),
      ...extra,
    };
  }

  function websiteNode(lang: Lang): Node {
    return {
      "@type": "WebSite",
      "@id": ids.web,
      url: url("/"),
      name: b.name,
      ...(b.alternate_name ? { alternateName: b.alternate_name } : {}),
      inLanguage: brief.idiomas.map((l) => LOCALES[l].htmlLang),
      publisher: { "@id": ids.negocio },
      description: tx(b.description, lang),
    };
  }

  const breadcrumbNode = (items: { name: string; url: string }[]): Node => ({
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: url(it.url) })),
  });

  const faqNode = (faqs: { q: string; a: string }[]): Node => ({
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  });

  /** Artículo del blog. Se une a la página como entidad principal (mainEntityOfPage). */
  function articleNode(a: {
    url: string;
    title: string;
    description: string;
    date: Date;
    updated?: Date;
    image?: string;
    author?: Node;
    lang: Lang;
  }): Node {
    return {
      "@type": "BlogPosting",
      "@id": `${url(a.url)}#articulo`,
      headline: a.title,
      description: a.description,
      datePublished: a.date.toISOString(),
      dateModified: (a.updated ?? a.date).toISOString(),
      inLanguage: LOCALES[a.lang].htmlLang,
      ...(a.image ? { image: url(a.image) } : {}),
      author: a.author ?? { "@id": ids.negocio },
      publisher: { "@id": ids.negocio },
      mainEntityOfPage: true,
    };
  }

  return { ids, abs: url, negocioNode, websiteNode, breadcrumbNode, faqNode, articleNode };
}

/**
 * Monta el @graph de una página: negocio + web + página + nodos propios.
 * BreadcrumbList, FAQPage y los nodos con `mainEntityOfPage: true` se enlazan a la página.
 */
export function grafoPagina(
  s: ReturnType<typeof crearSchema>,
  p: { lang: Lang; canonical: string; titulo: string; descripcion: string; imagen: string; pageType?: string; nodos?: Node[]; negocioExtra?: Node },
) {
  const idPagina = `${p.canonical}#pagina`;
  const pagina: Node = {
    "@type": p.pageType ?? "WebPage",
    "@id": idPagina,
    url: p.canonical,
    name: p.titulo,
    description: p.descripcion,
    inLanguage: LOCALES[p.lang].htmlLang,
    isPartOf: { "@id": s.ids.web },
    about: { "@id": s.ids.negocio },
    publisher: { "@id": s.ids.negocio },
    primaryImageOfPage: { "@type": "ImageObject", url: p.imagen, width: 1200, height: 630 },
  };
  const extra: Node[] = [];
  for (const n of p.nodos ?? []) {
    if (n["@type"] === "BreadcrumbList") {
      extra.push({ ...n, "@id": `${p.canonical}#migas` });
      pagina.breadcrumb = { "@id": `${p.canonical}#migas` };
    } else if (n["@type"] === "FAQPage") {
      extra.push({ ...n, "@id": `${p.canonical}#faq`, isPartOf: { "@id": idPagina } });
      pagina.hasPart = { "@id": `${p.canonical}#faq` };
    } else if (n.mainEntityOfPage === true) {
      const { mainEntityOfPage: _, ...resto } = n;
      extra.push({ ...resto, mainEntityOfPage: { "@id": idPagina } });
      if (resto["@id"]) pagina.mainEntity = { "@id": resto["@id"] };
    } else extra.push(n);
  }
  return { "@context": "https://schema.org", "@graph": [s.negocioNode(p.lang, p.negocioExtra), s.websiteNode(p.lang), pagina, ...extra] };
}
