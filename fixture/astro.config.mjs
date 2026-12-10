// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import nucleo from "@miwebpymes/nucleo";

// site, i18n, fuentes, sitemap, robots y llms los pone el núcleo desde brand/brief.json.
export default defineConfig({
  integrations: [nucleo({ llms: "./src/llms.ts" })],
  vite: { plugins: [tailwindcss()] },
});
