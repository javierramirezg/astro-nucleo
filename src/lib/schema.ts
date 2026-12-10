/**
 * Datos estructurados de esta web: las funciones de `schemaorg.ts` atadas al brief.
 *
 *   import { negocioNode, breadcrumbNode } from "@miwebpymes/nucleo/lib/schema";
 */
import { brief } from "virtual:nucleo/config";
import { crearSchema } from "./schemaorg.ts";

export type { Node } from "./schemaorg.ts";

const s = crearSchema(brief);

export const { ids, abs, negocioNode, websiteNode, breadcrumbNode, faqNode, articleNode } = s;
export const esquema = s;
