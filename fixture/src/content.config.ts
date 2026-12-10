/** Blog y páginas legales: una carpeta por idioma; el mismo nombre de archivo es la misma entrada. */
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const loader = (dir: string) => glob({ pattern: "**/*.md", base: `src/content/${dir}`, generateId: ({ entry }) => entry.replace(/\.md$/, "") });

const blog = defineCollection({
  loader: loader("blog"),
  schema: z.object({ title: z.string().max(55), slug: z.string(), description: z.string().min(50).max(154), date: z.coerce.date() }),
});

const paginas = defineCollection({
  loader: loader("paginas"),
  schema: z.object({ title: z.string(), slug: z.string(), description: z.string().min(50).max(154) }),
});

export const collections = { blog, paginas };
