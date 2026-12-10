import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parsearBrief } from "../src/brief/schema.mjs";
import { construirLlms, construirRobots } from "../src/lib/llms.ts";
import { diasSinHorario, filasHorario, textoHorario } from "../src/lib/horario.ts";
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

  it("alternate_name va como alternateName en el negocio y en la web, solo si existe", () => {
    const s = crearSchema(brief);
    assert.equal("alternateName" in s.negocioNode("es"), false);
    assert.equal("alternateName" in s.websiteNode("es"), false);
    const otro = crearSchema(parsearBrief({ ...ejemplo(), business: { ...ejemplo().business, alternate_name: "Brisa · Fisioterapia de barrio" } }));
    assert.equal(otro.negocioNode("es").alternateName, "Brisa · Fisioterapia de barrio");
    assert.equal(otro.websiteNode("en").alternateName, "Brisa · Fisioterapia de barrio");
    assert.equal(otro.negocioNode("es").name, "Brisa");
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
    assert.deepEqual(textoHorario([{ days: ["Saturday", "Sunday"], opens: "10:00", closes: "14:00" }], "en"), ["Saturday and Sunday · 10:00–14:00"]);
    assert.deepEqual(textoHorario([{ days: ["Monday", "Wednesday"], opens: "10:00", closes: "14:00" }], "es"), ["Lunes y miércoles · 10:00–14:00"]);
    assert.deepEqual(textoHorario([{ days: ["Monday", "Tuesday", "Thursday", "Saturday"], opens: "10:00", closes: "14:00" }], "es"), [
      "Lunes, martes, jueves y sábado · 10:00–14:00",
    ]);
    assert.deepEqual(textoHorario([{ days: ["Monday", "Tuesday", "Wednesday", "Thursday"], opens: "10:00", closes: "20:30" }], "es"), ["Lunes a jueves · 10:00–20:30"]);
  });

  it("junta los turnos partidos en una fila y da los días cerrados", () => {
    const h = [
      { days: ["Tuesday", "Wednesday", "Thursday"], opens: "13:00", closes: "16:30" },
      { days: ["Tuesday", "Wednesday", "Thursday"], opens: "20:00", closes: "23:30" },
      { days: ["Friday", "Saturday"], opens: "13:00", closes: "16:30" },
      { days: ["Saturday", "Friday"], opens: "20:00", closes: "00:30" },
      { days: ["Sunday"], opens: "13:00", closes: "17:00" },
    ] as Parameters<typeof filasHorario>[0];
    assert.deepEqual(filasHorario(h, "es"), [
      ["Martes a jueves", "13:00–16:30 · 20:00–23:30"],
      ["Viernes y sábado", "13:00–16:30 · 20:00–00:30"],
      ["Domingo", "13:00–17:00"],
    ]);
    assert.deepEqual(textoHorario(h, "en")[0], "Tuesday to Thursday · 13:00–16:30 · 20:00–23:30");
    assert.deepEqual(diasSinHorario(h), ["Monday"]);
  });

  it("robots.txt abre todo en producción y cierra todo si la web no es indexable", () => {
    assert.match(construirRobots(brief), /Allow: \/\n\nSitemap: https:\/\/fisio-brisa\.example\/sitemap-index\.xml/);
    assert.match(construirRobots({ ...brief, seo: { ...brief.seo, index: false } }), /Disallow: \//);
  });
});
