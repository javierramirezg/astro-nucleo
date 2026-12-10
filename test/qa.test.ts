import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { familia, validarJsonLd } from "../cli/qa/jsonld.mjs";
import { revisarRedirecciones } from "../cli/qa/redirecciones.mjs";
import { evaluarLighthouse, leerOpciones, mediana, muestraLighthouse, rutasSitemap } from "../cli/qa/muestra.mjs";
import { informeMarkdown } from "../cli/qa/informe.mjs";
import { normalizarRedirecciones } from "../cli/vercel.mjs";
import { agruparPorMensaje } from "../cli/qa.mjs";

const D = "https://fisio-brisa.example";
const tmp: string[] = [];
after(() => tmp.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const html = (...bloques: unknown[]) =>
  `<html><head>${bloques.map((b) => `<script type="application/ld+json">${typeof b === "string" ? b : JSON.stringify(b)}</script>`).join("")}</head></html>`;
const negocio = { "@type": ["MedicalClinic", "LocalBusiness"], "@id": `${D}/#negocio`, name: "Brisa", address: { "@type": "PostalAddress", streetAddress: "C/ Ejemplo 1", addressLocality: "Valencia", postalCode: "46001", addressCountry: "ES" }, telephone: "+34 960 000 000", url: `${D}/`, image: `${D}/og.jpg`, openingHoursSpecification: [{ "@type": "OpeningHoursSpecification", dayOfWeek: "Monday", opens: "09:00", closes: "14:00" }], geo: { "@type": "GeoCoordinates", latitude: 1, longitude: 2 } };
const grafo = (...nodos: unknown[]) => ({ "@context": "https://schema.org", "@graph": [negocio, ...nodos] });

describe("qa: JSON-LD", () => {
  it("un grafo correcto no da errores", () => {
    const r = validarJsonLd(html(grafo({ "@type": "WebSite", "@id": `${D}/#web`, name: "Brisa", url: `${D}/`, publisher: { "@id": `${D}/#negocio` } })));
    assert.deepEqual(r.errores, []);
    assert.deepEqual(r.avisos, []);
    assert.ok(r.tipos.includes("MedicalClinic"));
  });

  it("JSON roto y @context ajeno", () => {
    const r = validarJsonLd(html("{ roto", { "@context": "https://example.org", "@type": "Thing" }));
    assert.equal(r.errores.length, 2);
    assert.match(r.errores[0]!, /no se puede parsear/);
    assert.match(r.errores[1]!, /@context/);
  });

  it("referencia a un @id que no existe", () => {
    const r = validarJsonLd(html(grafo({ "@type": "WebPage", name: "x", url: `${D}/`, isPartOf: { "@id": `${D}/#web` } })));
    assert.equal(r.errores.length, 1);
    assert.match(r.errores[0]!, /#web/);
  });

  it("una referencia a un @id de otra página de la web vale si se pasan los ids del sitio", () => {
    const pagina = html(grafo({ "@type": "WebPage", name: "x", url: `${D}/`, about: { "@id": `${D}/carta/#carta` } }));
    assert.equal(validarJsonLd(pagina).errores.length, 1);
    assert.deepEqual(validarJsonLd(pagina, { idsSitio: new Set([`${D}/carta/#carta`]) }).errores, []);
    assert.match(validarJsonLd(pagina, { idsSitio: new Set() }).errores[0]!, /no existe en la web/);
    assert.ok(validarJsonLd(pagina).ids.includes(`${D}/#negocio`));
  });

  it("nodo del grafo sin @type", () => {
    const r = validarJsonLd(html(grafo({ name: "suelto" })));
    assert.match(r.errores.join(), /sin @type/);
  });

  it("campos obligatorios de Google: negocio, FAQ, migas y producto", () => {
    const r = validarJsonLd(
      html({
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "Restaurant", name: "Sin dirección" },
          { "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: "¿?", acceptedAnswer: { "@type": "Answer" } }] },
          { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Inicio" }, { "@type": "ListItem", position: 2, name: "Aquí" }] },
          { "@type": "Product", name: "Bono", offers: { "@type": "Offer", priceCurrency: "EUR" } },
        ],
      }),
    );
    const t = r.errores.join("\n");
    assert.match(t, /Restaurant\): falta "address"/);
    assert.match(t, /Answer\): falta "text"/);
    assert.match(t, /itemListElement\[0\]: falta "item"/);
    assert.doesNotMatch(t, /itemListElement\[1\]/); // el último puede ir sin item
    assert.match(t, /Offer\): falta "price" o "priceSpecification"/);
  });

  it("una Offer fuera de un Product solo avisa", () => {
    const r = validarJsonLd(html(grafo({ "@type": "Service", name: "Fisio", offers: { "@type": "Offer" } })));
    assert.deepEqual(r.errores, []);
    assert.match(r.avisos.join(), /Offer/);
  });

  it("recomendados como aviso y referencias resueltas", () => {
    const r = validarJsonLd(html(grafo({ "@type": "BlogPosting", headline: "x", datePublished: "2026-01-01", author: { "@id": `${D}/#negocio` } })));
    assert.deepEqual(r.errores, []);
    assert.deepEqual(r.avisos.length, 1);
    assert.match(r.avisos[0]!, /"image"/);
  });

  it("un Physician que es una persona se revisa como Person; un negocio anidado solo avisa", () => {
    const persona = { "@type": "Physician", "@id": `${D}/equipo/x/#persona`, name: "Dra. X", jobTitle: "Dermatóloga", worksFor: { "@id": `${D}/#negocio` } };
    const r = validarJsonLd(html(grafo(persona, { "@type": "Person", name: "Y", worksFor: { "@type": "Store", name: "Tienda" } })));
    assert.deepEqual(r.errores, []);
    assert.match(r.avisos.join("\n"), /Store\): falta "address", obligatorio/);
    assert.doesNotMatch(r.avisos.join("\n"), /Store\): falta "telephone"/);
  });

  it("familias de tipos", () => {
    assert.equal(familia("Dentist"), "LocalBusiness");
    assert.equal(familia("HomeGoodsStore"), "LocalBusiness");
    assert.equal(familia("BlogPosting"), "Article");
    assert.equal(familia("ContactPage"), "WebPage");
    assert.equal(familia("FAQPage"), "FAQPage");
  });
});

describe("qa: redirecciones", () => {
  const existe = (r: string) => ["/", "/servicios/", "/blog/nuevo/"].includes(r.split(/[?#]/)[0]!);
  const revisar = (l: unknown) => revisarRedirecciones(normalizarRedirecciones(l), existe, D);

  it("correctas", () => {
    const r = revisar([{ desde: "/viejo", hacia: "/servicios/" }, { desde: "/b", hacia: `${D}/blog/nuevo/` }, { desde: "/fuera", hacia: "https://otra.example/" }]);
    assert.deepEqual(r, { errores: [], avisos: [] });
  });

  it("destino inexistente, origen repetido y patrones", () => {
    const r = revisar([{ desde: "/a", hacia: "/no-existe/" }, { desde: "/a", hacia: "/servicios/" }, { desde: "/x/:slug", hacia: "/blog/:slug/" }]);
    assert.match(r.errores.join("\n"), /\/no-existe\/: el destino no existe/);
    assert.match(r.errores.join("\n"), /origen repetido/);
    assert.match(r.avisos.join(), /comodines/);
  });

  it("cadenas y bucles", () => {
    const cadena = revisar([{ desde: "/a", hacia: "/b/" }, { desde: "/b", hacia: "/servicios/" }]);
    assert.match(cadena.errores.join(), /cadena de redirecciones: \/a → \/b → \/servicios/);
    const bucle = revisar([{ desde: "/a", hacia: "/b" }, { desde: "/b", hacia: "/a/" }]);
    assert.match(bucle.errores.join(), /bucle de redirecciones/);
    const propia = revisar([{ desde: "/a/", hacia: "/a" }]);
    assert.match(propia.errores.join(), /a sí misma/);
  });

  it("avisa si el origen sigue existiendo", () => {
    const r = revisar([{ desde: "/servicios/", hacia: "/blog/nuevo/" }]);
    assert.match(r.avisos.join(), /sigue existiendo/);
  });
});

describe("qa: muestra y sitemap", () => {
  it("lee el sitemap índice", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nucleo-qa-"));
    tmp.push(dir);
    fs.writeFileSync(path.join(dir, "sitemap-index.xml"), `<sitemapindex><sitemap><loc>${D}/sitemap-0.xml</loc></sitemap></sitemapindex>`);
    fs.writeFileSync(path.join(dir, "sitemap-0.xml"), `<urlset><url><loc>${D}/</loc></url><url><loc>${D}/blog/</loc></url><url><loc>${D}/blog/</loc></url></urlset>`);
    assert.deepEqual(rutasSitemap(dir), ["/", "/blog/"]);
  });

  it("portada, blog, contacto y una de cada tipo, sin otros idiomas ni paginación", () => {
    const rutas = ["/", "/aviso-legal/", "/blog/", "/blog/2/", "/blog/a/", "/blog/b/", "/contacto/", "/servicios/", "/servicios/x/", "/servicios/y/", "/sobre-nosotros/", "/en/", "/en/blog/"];
    assert.deepEqual(muestraLighthouse(rutas, { prefijosIdioma: ["en"] }), ["/", "/blog/", "/contacto/", "/aviso-legal/", "/blog/a/", "/servicios/x/"]);
    assert.equal(muestraLighthouse(rutas, { max: 2 }).length, 2);
  });
});

describe("qa: Lighthouse", () => {
  const ej = (url: string, perf: number, a11y = 1) => ({ url, puntuaciones: { performance: perf, accessibility: a11y, "best-practices": 1, seo: 1 }, fallos: { accessibility: a11y < 1 ? ["Contraste"] : [] } });

  it("mediana", () => {
    assert.equal(mediana([0.9, 1, 0.95]), 0.95);
    assert.equal(mediana([1, 0.9]), 0.95);
  });

  it("rendimiento: < 0,95 error, < 1 aviso; resto: < 1 error", () => {
    const r = evaluarLighthouse([ej("/a", 0.97), ej("/a", 0.98), ej("/a", 0.9), ej("/b", 0.9), ej("/b", 0.92), ej("/b", 1), ej("/c", 1, 0.96), ej("/c", 1, 0.96), ej("/c", 1, 1)], "móvil");
    assert.equal(r.avisos.length, 1);
    assert.match(r.avisos[0]!, /móvil \/a: rendimiento 97/);
    assert.equal(r.errores.length, 2);
    assert.match(r.errores.join("\n"), /\/b: rendimiento 92/);
    assert.match(r.errores.join("\n"), /\/c: accesibilidad 96 \(Contraste\)/);
    assert.deepEqual(r.tabla["/a"], { performance: 97, accessibility: 100, "best-practices": 100, seo: 100 });
  });

  it("sin puntuación es error", () => {
    const r = evaluarLighthouse([{ url: "/x", puntuaciones: { performance: null, accessibility: 1, "best-practices": 1, seo: 1 } }], "escritorio");
    assert.match(r.errores[0]!, /no dio puntuación de rendimiento/);
  });
});

describe("qa: opciones e informe", () => {
  it("agrupa mensajes repetidos en varias páginas", () => {
    const r = agruparPorMensaje([["/a/", "m1"], ["/b/", "m1"], ["/c/", "m1"], ["/d/", "m1"], ["/a/", "m2"]]);
    assert.deepEqual(r, ["m1 — en 4 páginas: /a/, /b/, /c/ y 1 más", "/a/ — m2"]);
  });

  it("por defecto, --rapido y --solo", () => {
    assert.deepEqual(leerOpciones([]), { rapido: false, pasos: ["check", "build", "verificar", "jsonld", "enlaces", "axe", "lighthouse", "redirecciones"], maxUrls: 60, ejecuciones: 3, externos: true });
    assert.ok(!leerOpciones(["--rapido"]).pasos.includes("lighthouse"));
    assert.deepEqual(leerOpciones(["--solo", "axe,jsonld", "--max-urls=10", "--sin-externos"]), { rapido: false, pasos: ["jsonld", "axe"], maxUrls: 10, ejecuciones: 3, externos: false });
    assert.throws(() => leerOpciones(["--solo", "nada"]), /paso desconocido/);
    assert.throws(() => leerOpciones(["--max-urls", "0"]), /entero positivo/);
  });

  it("informe en markdown", () => {
    const md = informeMarkdown({
      web: "Brisa", dominio: D, fecha: "2026-12-10", segundos: 75, resultado: "error", opciones: { rapido: true }, versiones: { nucleo: "1.2.0" }, servidor: { base: "http://127.0.0.1:1", pid: 42 },
      pasos: [
        { id: "build", nombre: "2. Build", estado: "ok", segundos: 3, errores: [], avisos: [] },
        { id: "axe", nombre: "7. axe", estado: "error", segundos: 2, errores: ["móvil /: contraste"], avisos: [] },
        { id: "lighthouse", nombre: "8. Lighthouse", estado: "omitido", segundos: 0, errores: [], avisos: [], nota: "omitido (--rapido)" },
      ],
    });
    assert.match(md, /✖ con errores/);
    assert.match(md, /1 min 15 s/);
    assert.match(md, /PID 42/);
    assert.match(md, /- móvil \/: contraste/);
    assert.match(md, /omitido \(--rapido\)/);
  });
});
