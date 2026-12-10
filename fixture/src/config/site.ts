/** Adaptador tipado del brief: todo lo de la web sale de brand/brief.json. */
import { defineSite } from "@miwebpymes/nucleo/brief";
import brief from "../../brand/brief.json";

export const site = defineSite(brief, {
  /** Rutas fijas por idioma (propias de esta web). */
  rutas: {
    inicio: { es: "/", en: "/en/" },
    contacto: { es: "/contacto/", en: "/en/contact/" },
    legal: { es: "/aviso-legal/", en: "/en/legal-notice/" },
    blog: { es: "/blog/", en: "/en/blog/" },
  },
});
