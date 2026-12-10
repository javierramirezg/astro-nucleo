#!/usr/bin/env node
// @ts-check
/**
 * CLI del núcleo. Se ejecuta desde la carpeta de la web:
 *
 *   nucleo marca [--check]        tokens, favicons, og.jpg y manifest desde brand/brief.json
 *   nucleo verificar [--strict]   revisa dist/ tras el build
 *   nucleo vercel [--check]       genera vercel.json (cabeceras, CSP report-only, redirecciones)
 */
const [comando, ...args] = process.argv.slice(2);
const raiz = process.cwd();

const comandos = {
  marca: () => import("./marca.mjs"),
  verificar: () => import("./verificar.mjs"),
  vercel: () => import("./vercel.mjs"),
};

if (!comando || !(comando in comandos)) {
  console.log(`
  Uso: nucleo <comando> [opciones]

    marca [--check]        Genera src/styles/marca.css, favicons, og.jpg y site.webmanifest
    verificar [--strict]   Revisa el HTML de dist/ (enlaces, metadatos, hreflang, noindex…)
    vercel [--check]       Genera vercel.json desde la base común del núcleo
`);
  process.exit(comando ? 1 : 0);
}

const mod = await comandos[/** @type {keyof typeof comandos} */ (comando)]();
const codigo = await mod.main(raiz, args);
process.exit(codigo);
