import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parsearBrief } from "../src/brief/schema.mjs";
import { construirLlms, construirRobots } from "../src/lib/llms.ts";
import { textoHorario } from "../src/lib/horario.ts";
import { crearSchema, grafoPagina } from "../src/lib/schemaorg.ts";
import { ejemplo } from "./ayuda.ts";

const brief = parsearBrief(ejemplo());

describe("schema.org", () => {
  it("name es el nombre comercial y legalName la razón social", () => {
    const n = crearSchema(brief).negocioNode("es");
    assert.equal(n.name, "Brisa");
    assert.equal(n.legalName, "Brisa Fisioterapia, S.L. (ficticia)");
    assert.deepEqual(n["@type"], ["MedicalClinic", "LocalBusiness"]);
  });

  it("el @id del negocio es #negocio salvo que el brief diga otro (schema_id)", () => {
    assert.equal(crearSchema(brief).ids.negocio, "https://fisio-brisa.example/#negocio");
    const otro = parsearBrief({ ...ejemplo(), business: { ...ejemplo().business, schema_id: "clinica" } });
    const s = crearSchema(otro);
    assert.equal(s.ids.negocio, "https://fisio-brisa.example/#clinica");
    assert.equal(s.negocioNode("es")["@id"], "https://fisio-brisa.example/#clinica");
    assert.equal(s.websiteNode("es").publisher && (s.websiteNode("es").publisher as { "@id": string })["@id"], "https://fisio-brisa.example/#clinica");
  });

  it("negocioNode acepta las propiedades del sector", () => {
    const n = crearSchema(brief).negocioNode("en", { medicalSpecialty: ["Physiotherapy"] });
    assert.deepEqual(n.medicalSpecialty, ["Physiotherapy"]);
    assert.equal(n.url, "https://fisio-brisa.example/en/");
  });

  it("el grafo enlaza migas, FAQ y artículo con la página", () => {
    const s = crearSchema(brief);
    const g = grafoPagina(s, {
      lang: "es",
      canonical: "https://fisio-brisa.example/blog/a/",
      titulo: "A | Brisa",
      descripcion: "d",
      imagen: "https://fisio-brisa.example/og.jpg",
      nodos: [
        s.breadcrumbNode([{ name: "Inicio", url: "/" }]),
        s.faqNode([{ q: "¿?", a: "Sí." }]),
        s.articleNode({ url: "/blog/a/", title: "A", description: "d", date: new Date("2026-01-01"), lang: "es" }),
      ],
    });
    const pagina = g["@graph"][2]!;
    assert.deepEqual(pagina.breadcrumb, { "@id": "https://fisio-brisa.example/blog/a/#migas" });
    assert.deepEqual(pagina.hasPart, { "@id": "https://fisio-brisa.example/blog/a/#faq" });
    assert.deepEqual(pagina.mainEntity, { "@id": "https://fisio-brisa.example/blog/a/#articulo" });
  });
});

describe("llms.txt y robots.txt", () => {
  it("lleva la cabecera, los datos clave y las secciones de la web", () => {
    const txt = construirLlms(brief, "es", [{ titulo: "Servicios", enlaces: [{ titulo: "Espalda", url: "/espalda/", descripcion: "Dolor lumbar." }] }]);
    assert.match(txt, /^# Brisa\n\n> Centro de fisioterapia/);
    assert.match(txt, /Nota: web de demostración de MiWebPymes/);
    assert.match(txt, /- Horario: Lunes a jueves · 09:00–20:00; Viernes · 09:00–15:00\. Con cita previa\./);
    assert.match(txt, /## Servicios\n\n- \[Espalda\]\(https:\/\/fisio-brisa\.example\/espalda\/\): Dolor lumbar\./);
    assert.match(txt, /## Optional/);
  });

  it("agrupa los días del horario", () => {
    assert.deepEqual(textoHorario([{ days: ["Saturday", "Sunday"], opens: "10:00", closes: "14:00" }], "en"), ["Saturday, Sunday · 10:00–14:00"]);
    assert.deepEqual(textoHorario([{ days: ["Monday", "Wednesday"], opens: "10:00", closes: "14:00" }], "es"), ["Lunes, miércoles · 10:00–14:00"]);
  });

  it("robots.txt abre todo en producción y cierra todo si la web no es indexable", () => {
    assert.match(construirRobots(brief), /Allow: \/\n\nSitemap: https:\/\/fisio-brisa\.example\/sitemap-index\.xml/);
    assert.match(construirRobots({ ...brief, seo: { ...brief.seo, index: false } }), /Disallow: \//);
  });
});
