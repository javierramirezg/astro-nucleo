/**
 * Generación de la imagen Open Graph desde el brief.
 *
 * Es la miniatura que aparece al compartir el sitio en WhatsApp, LinkedIn o
 * Slack. Sin ella el enlace sale desnudo, y con la del proyecto anterior sale
 * peor todavía. Se genera con la paleta, la forma y los datos del cliente, así
 * que siempre corresponde al sitio que representa.
 *
 * El diseño no depende de una tipografía concreta: el peso visual lo llevan el
 * bloque de marca, el color y la composición. Así el resultado es correcto
 * aunque la fuente del brief no esté instalada en la máquina que construye.
 */

import { execFileSync } from "child_process";

/** Dimensiones canónicas de una tarjeta Open Graph. */
export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

/** Escapa lo que XML no admite dentro de un nodo de texto. */
const esc = (text) =>
  String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/**
 * Familias instaladas en el sistema, en minúsculas.
 *
 * Se consulta una sola vez. Si `fc-list` no existe (Windows, contenedores
 * mínimos) se devuelve un conjunto vacío y todo cae al fallback genérico, que
 * es exactamente el comportamiento deseado.
 */
let installedFonts;
function systemFonts() {
  if (installedFonts) return installedFonts;
  try {
    const out = execFileSync("fc-list", [":", "family"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 4000,
    });
    installedFonts = new Set(
      out
        .split("\n")
        .flatMap((line) => line.split(","))
        .map((name) => name.trim().toLowerCase())
        .filter(Boolean),
    );
  } catch {
    installedFonts = new Set();
  }
  return installedFonts;
}

/**
 * Cascada de fuentes para el SVG.
 * La de marca va primera; detrás, familias que existen en casi cualquier
 * sistema, para que el texto nunca se renderice con la de último recurso.
 */
function fontStack(family, fallbacks = []) {
  const serif = fallbacks.includes("serif");
  const fallback = serif
    ? "Georgia, 'Times New Roman', serif"
    : "Helvetica, Arial, 'DejaVu Sans', sans-serif";
  return `'${family}', ${fallback}`;
}

/**
 * Ancho medio de un carácter como fracción del tamaño de fuente.
 *
 * Sin cargar el archivo de fuente y sumar anchos de glifo no hay medida exacta,
 * y para un titular de dos líneas esa maquinaria no compensa. El valor es
 * deliberadamente generoso: pasarse de ancho deja una línea cortada por el
 * borde del lienzo, mientras que quedarse corto solo deja algo más de aire.
 */
const CHAR_WIDTH_RATIO = 0.6;

/** Parte un texto en líneas que quepan en `maxChars`. */
function wrap(text, maxChars, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines) return { lines, overflow: true };
    }
  }
  if (current) {
    if (lines.length === maxLines) return { lines, overflow: true };
    lines.push(current);
  }

  // Una palabra sola más larga que la línea desbordaría igualmente.
  const overflow = lines.some((line) => line.length > maxChars);
  return { lines, overflow };
}

/**
 * Encaja un texto en un ancho dado probando tamaños de mayor a menor.
 *
 * Un claim de cuatro palabras merece ocupar la tarjeta entera; uno de quince
 * necesita bajar de cuerpo. Elegir un tamaño fijo obliga a que uno de los dos
 * casos salga mal.
 */
function fitText(text, availableWidth, maxLines, sizes) {
  for (const size of sizes) {
    const maxChars = Math.floor(availableWidth / (size * CHAR_WIDTH_RATIO));
    const { lines, overflow } = wrap(text, maxChars, maxLines);
    if (!overflow) return { lines, size };
  }

  // Ni con el cuerpo más pequeño entra: se recorta antes que desbordar.
  const size = sizes[sizes.length - 1];
  const maxChars = Math.floor(availableWidth / (size * CHAR_WIDTH_RATIO));
  const { lines } = wrap(text, maxChars, maxLines);
  if (lines.length) {
    lines[lines.length - 1] = lines[lines.length - 1].slice(0, maxChars - 1).trimEnd() + "…";
  }
  return { lines, size };
}

/** "Estudio Norte" → "EN" */
function initials(name) {
  const words = String(name)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2))
    .toUpperCase()
    .slice(0, 2);
}

/**
 * Construye el SVG de la tarjeta.
 *
 * @param {object} brief    Brand brief completo.
 * @param {object} palette  Paleta del modo claro ya derivada.
 * @returns {string} SVG listo para rasterizar.
 */
export function buildOgSvg(brief, palette) {
  const { brand } = brief;
  const fonts = brand.fonts;
  // Textos en el idioma por defecto de la web.
  const lang = brief.idiomas?.[0] ?? "es";
  const t = (v) => (typeof v === "string" ? v : (v?.[lang] ?? v?.es ?? ""));
  const business = {
    name: brief.business.name,
    claim: t(brief.business.claim),
    sector: t(brief.business.sector),
    domain: brief.business.domain,
  };

  const headingStack = fontStack(fonts.headings.family, fonts.headings.fallbacks);
  const bodyStack = fontStack(fonts.body.family, fonts.body.fallbacks);

  const radius = { sharp: 0, soft: 16, rounded: 28, pill: 44 }[brand.shape?.radius] ?? 16;
  const markSize = 104;

  // El titular es el claim, que es lo que vende. El nombre va arriba, pequeño,
  // porque en el timeline ya viaja junto al dominio.
  const MARGIN = 80;
  const { lines: claimLines, size: claimSize } = fitText(
    business.claim,
    OG_WIDTH - MARGIN * 2,
    3,
    [82, 72, 64, 56, 48, 42],
  );
  const claimLead = claimSize * 1.14;

  // Bloque de texto centrado verticalmente en el espacio bajo la cabecera.
  const blockHeight = claimLines.length * claimLead;
  const claimTop = 300 - blockHeight / 2 + claimSize * 0.82;

  const domain = business.domain.replace(/^https?:\/\//, "").replace(/\/$/, "");

  // El nombre convive con el bloque de marca, así que dispone de menos ancho.
  const { lines: nameLines, size: nameSize } = fitText(
    business.name,
    OG_WIDTH - MARGIN * 2 - markSize - 28,
    1,
    [36, 32, 28, 24],
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}"
     viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  <defs>
    <linearGradient id="wash" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${palette["surface-raised"]}"/>
      <stop offset="100%" stop-color="${palette.surface}"/>
    </linearGradient>
  </defs>

  <!-- Fondo -->
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#wash)"/>

  <!-- Barra de acento: da color a la miniatura incluso a tamaño diminuto -->
  <rect x="0" y="0" width="${OG_WIDTH}" height="12" fill="${palette.accent}"/>

  <!-- Marca de agua geométrica, recortada por el borde derecho -->
  <circle cx="${OG_WIDTH - 60}" cy="${OG_HEIGHT + 40}" r="300"
          fill="${palette["brand-subtle"]}" opacity="0.85"/>

  <!-- Cabecera: bloque de marca + nombre -->
  <g transform="translate(${MARGIN}, 84)">
    <rect width="${markSize}" height="${markSize}" rx="${radius}" fill="${palette.brand}"/>
    <text x="${markSize / 2}" y="${markSize / 2}" fill="${palette["on-brand"]}"
          font-family="${esc(headingStack)}" font-size="46" font-weight="700"
          text-anchor="middle" dominant-baseline="central">${esc(initials(business.name))}</text>

    <text x="${markSize + 28}" y="${markSize / 2 - 12}" fill="${palette["on-surface-strong"]}"
          font-family="${esc(headingStack)}" font-size="${nameSize}" font-weight="700"
          dominant-baseline="central">${esc(nameLines[0] ?? business.name)}</text>
    <text x="${markSize + 28}" y="${markSize / 2 + 24}" fill="${palette["on-surface-muted"]}"
          font-family="${esc(bodyStack)}" font-size="24"
          dominant-baseline="central">${esc(business.sector)}</text>
  </g>

  <!-- Claim -->
  <g font-family="${esc(headingStack)}" font-size="${claimSize}" font-weight="700"
     fill="${palette["on-surface-strong"]}">
${claimLines
  .map((line, i) => `    <text x="80" y="${Math.round(claimTop + i * claimLead)}">${esc(line)}</text>`)
  .join("\n")}
  </g>

  <!-- Pie: filete de marca + dominio -->
  <rect x="${MARGIN}" y="${OG_HEIGHT - 96}" width="72" height="6" rx="3" fill="${palette.accent}"/>
  <text x="${MARGIN}" y="${OG_HEIGHT - 54}" fill="${palette["on-surface-muted"]}"
        font-family="${esc(bodyStack)}" font-size="26">${esc(domain)}</text>
</svg>
`.trim();
}

/**
 * Rasteriza la tarjeta a JPEG (1200×630).
 *
 * JPEG y sin transparencia: algunos clientes de correo y de mensajería
 * componen el alfa sobre negro y el resultado sale ilegible.
 *
 * @returns {Promise<{buffer: Buffer, note?: string}>}
 */
export async function renderOgImage(brief, palette) {
  const { default: sharp } = await import("sharp");
  const svg = buildOgSvg(brief, palette);

  const buffer = await sharp(Buffer.from(svg), { density: 144 })
    .resize(OG_WIDTH, OG_HEIGHT, { fit: "cover" })
    .flatten({ background: palette.surface })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();

  const fonts = brief.brand.fonts;
  const missing = [fonts.headings.family, fonts.body.family].filter(
    (family) => !systemFonts().has(family.toLowerCase()),
  );

  return {
    buffer,
    note: missing.length
      ? `La imagen OG se generó con tipografía sustituta: ${missing.join(", ")} no está instalada ` +
        "en esta máquina. El diseño no depende de ella, pero para una tarjeta con la tipografía " +
        "exacta, instala la fuente o aporta brand.assets.og_image."
      : undefined,
  };
}

/**
 * Rasteriza un SVG cuadrado a PNG del tamaño pedido.
 *
 * El SVG cubre casi todo, pero Android, iOS y algunos lectores de manifest
 * exigen mapas de bits en tamaños concretos. Se rasterizan del mismo favicon,
 * así que no hay dos identidades que mantener sincronizadas.
 *
 * @param {string} svg
 * @param {number} size
 * @param {string} [background] Fondo opaco (iOS pinta de negro la transparencia).
 */
export async function renderPng(svg, size, background) {
  const { default: sharp } = await import("sharp");
  let img = sharp(Buffer.from(svg), { density: 384 }).resize(size, size, { fit: "contain", background: background ?? { r: 0, g: 0, b: 0, alpha: 0 } });
  if (background) img = img.flatten({ background });
  return img.png({ compressionLevel: 9 }).toBuffer();
}

/**
 * Empaqueta PNG en un .ico (formato admitido desde Windows Vista: cada
 * entrada del directorio apunta a un PNG completo).
 *
 * @param {{size: number, png: Buffer}[]} images
 */
export function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reservado
  header.writeUInt16LE(1, 2); // 1 = icono
  header.writeUInt16LE(images.length, 4);

  const dir = Buffer.alloc(16 * images.length);
  let offset = 6 + dir.length;
  images.forEach(({ size, png }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o); // ancho (0 = 256)
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1); // alto
    dir.writeUInt8(0, o + 2); // colores de paleta
    dir.writeUInt8(0, o + 3); // reservado
    dir.writeUInt16LE(1, o + 4); // planos
    dir.writeUInt16LE(32, o + 6); // bits por píxel
    dir.writeUInt32LE(png.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += png.length;
  });

  return Buffer.concat([header, dir, ...images.map((i) => i.png)]);
}

export { fitText, initials, wrap };
