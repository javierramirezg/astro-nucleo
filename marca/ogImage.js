/**
 * Generación de la imagen Open Graph desde el brief.
 *
 * Es la miniatura que aparece al compartir el sitio en WhatsApp, LinkedIn o
 * Slack. Sin ella el enlace sale desnudo, y con la del proyecto anterior sale
 * peor todavía. Se genera con la paleta, la forma y los datos del cliente, así
 * que siempre corresponde al sitio que representa.
 *
 * Tipografía: el texto se dibuja como trazos (`<path>`) con el archivo de la
 * fuente del brief (ver `fuentes.js`), así que sale igual en cualquier máquina
 * sin instalar nada. Si la fuente no se puede obtener, cae a `<text>` con una
 * cascada de sustitutas; el diseño aguanta porque el peso visual lo llevan el
 * bloque de marca, el color y la composición.
 */

import { cargarFuente } from "./fuentes.js";

/** Dimensiones canónicas de una tarjeta Open Graph. */
export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

/** Pesos con los que se dibuja la tarjeta (se usa el disponible más cercano). */
const PESO_TITULOS = 700;
const PESO_TEXTO = 400;

/** Escapa lo que XML no admite dentro de un nodo de texto. */
const esc = (text) =>
  String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/**
 * Cascada de fuentes para el `<text>` de reserva.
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
 * Ancho medio de un carácter como fracción del tamaño de fuente, para cuando
 * no hay archivo de fuente con el que medir. Deliberadamente generoso: pasarse
 * de ancho deja una línea cortada por el borde, quedarse corto solo da aire.
 */
const CHAR_WIDTH_RATIO = 0.6;

/** Medida aproximada (sin fuente). */
const medirAprox = (text, size) => String(text).length * size * CHAR_WIDTH_RATIO;

/** ¿Tiene la fuente glifo para todos los caracteres? (el TTF es solo latino) */
function cubre(font, text) {
  if (!font) return false;
  return [...String(text)].every((c) => /\s/.test(c) || font.charToGlyphIndex(c) > 0);
}

/** Medida exacta con la fuente si la cubre; si no, la aproximada. */
const medidor = (font) => (text, size) => (cubre(font, text) ? font.getAdvanceWidth(String(text), size) : medirAprox(text, size));

/** Parte un texto en líneas que quepan en `maxChars` (medida por caracteres). */
function wrap(text, maxChars, maxLines) {
  return wrapAncho(text, maxChars, maxLines, (s) => s.length);
}

/** Parte un texto en líneas que no pasen de `maxWidth` según `medir`. */
function wrapAncho(text, maxWidth, maxLines, medir) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (medir(candidate) <= maxWidth) {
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
  const overflow = lines.some((line) => medir(line) > maxWidth);
  return { lines, overflow };
}

/**
 * Encaja un texto en un ancho dado probando tamaños de mayor a menor.
 *
 * Un claim de cuatro palabras merece ocupar la tarjeta entera; uno de quince
 * necesita bajar de cuerpo. Elegir un tamaño fijo obliga a que uno de los dos
 * casos salga mal.
 *
 * @param {(text: string, size: number) => number} [medir] ancho en px; por defecto, aproximado.
 */
function fitText(text, availableWidth, maxLines, sizes, medir = medirAprox) {
  for (const size of sizes) {
    const { lines, overflow } = wrapAncho(text, availableWidth, maxLines, (s) => medir(s, size));
    if (!overflow) return { lines, size };
  }

  // Ni con el cuerpo más pequeño entra: se recorta antes que desbordar.
  const size = sizes[sizes.length - 1];
  const { lines } = wrapAncho(text, availableWidth, maxLines, (s) => medir(s, size));
  if (lines.length) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && medir(`${last}…`, size) > availableWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = last.trimEnd() + "…";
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
 * Un texto de la tarjeta: trazos con la fuente si la hay y cubre los
 * caracteres; si no, `<text>` con la cascada de sustitutas.
 *
 * @param {object} o
 * @param {any} o.font          fuente de opentype.js o null
 * @param {string} o.stack      cascada CSS para el `<text>` de reserva
 * @param {string} o.text
 * @param {number} o.x
 * @param {number} o.y          línea base, o centro vertical si `central`
 * @param {number} o.size
 * @param {string} o.fill
 * @param {number} [o.weight]
 * @param {boolean} [o.middle]  centrado horizontal en x
 * @param {boolean} [o.central] centrado vertical en y
 */
function texto({ font, stack, text, x, y, size, fill, weight, middle = false, central = false }) {
  if (cubre(font, text)) {
    const ancho = font.getAdvanceWidth(text, size);
    const x0 = middle ? x - ancho / 2 : x;
    // Centro óptico: la mitad de la altura de las mayúsculas.
    const cap = font.tables?.os2?.sCapHeight || font.ascender * 0.7;
    const base = central ? y + (cap / font.unitsPerEm) * size / 2 : y;
    const d = font.getPath(text, x0, base, size).toPathData(2);
    return `<path fill="${fill}" d="${d}"/>`;
  }
  const attrs = [
    `x="${x}"`,
    `y="${y}"`,
    `fill="${fill}"`,
    `font-family="${esc(stack)}"`,
    `font-size="${size}"`,
    weight ? `font-weight="${weight}"` : "",
    middle ? `text-anchor="middle"` : "",
    central ? `dominant-baseline="central"` : "",
  ].filter(Boolean);
  return `<text ${attrs.join(" ")}>${esc(text)}</text>`;
}

/**
 * Construye el SVG de la tarjeta.
 *
 * @param {object} brief    Brand brief completo.
 * @param {object} palette  Paleta del modo claro ya derivada.
 * @param {{titulos?: any, texto?: any}} [fuentes] Fuentes de opentype.js (o nada: `<text>`).
 * @returns {string} SVG listo para rasterizar.
 */
export function buildOgSvg(brief, palette, fuentes = {}) {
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

  const fT = fuentes.titulos ?? null;
  const fB = fuentes.texto ?? null;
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
    medidor(fT),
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
    medidor(fT),
  );

  const strong = palette["on-surface-strong"];
  const muted = palette["on-surface-muted"];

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
    ${texto({ font: fT, stack: headingStack, text: initials(business.name), x: markSize / 2, y: markSize / 2, size: 46, fill: palette["on-brand"], weight: 700, middle: true, central: true })}
    ${texto({ font: fT, stack: headingStack, text: nameLines[0] ?? business.name, x: markSize + 28, y: markSize / 2 - 12, size: nameSize, fill: strong, weight: 700, central: true })}
    ${texto({ font: fB, stack: bodyStack, text: business.sector, x: markSize + 28, y: markSize / 2 + 24, size: 24, fill: muted, central: true })}
  </g>

  <!-- Claim -->
${claimLines
  .map((line, i) => `  ${texto({ font: fT, stack: headingStack, text: line, x: MARGIN, y: Math.round(claimTop + i * claimLead), size: claimSize, fill: strong, weight: 700 })}`)
  .join("\n")}

  <!-- Pie: filete de marca + dominio -->
  <rect x="${MARGIN}" y="${OG_HEIGHT - 96}" width="72" height="6" rx="3" fill="${palette.accent}"/>
  ${texto({ font: fB, stack: bodyStack, text: domain, x: MARGIN, y: OG_HEIGHT - 54, size: 26, fill: muted })}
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
  const fonts = brief.brand.fonts;
  const [titulos, cuerpo] = await Promise.all([
    cargarFuente(fonts.headings.family, PESO_TITULOS),
    cargarFuente(fonts.body.family, PESO_TEXTO),
  ]);
  const svg = buildOgSvg(brief, palette, { titulos: titulos.fuente, texto: cuerpo.fuente });

  const buffer = await sharp(Buffer.from(svg), { density: 144 })
    .resize(OG_WIDTH, OG_HEIGHT, { fit: "cover" })
    .flatten({ background: palette.surface })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();

  const fallos = [
    [fonts.headings.family, titulos],
    [fonts.body.family, cuerpo],
  ].filter(([, r]) => !r.fuente);
  const unicos = [...new Map(fallos.map(([f, r]) => [f, r.motivo])).entries()];

  return {
    buffer,
    note: unicos.length
      ? `La imagen OG se generó con tipografía sustituta: no se pudo obtener ${unicos
          .map(([f, m]) => `${f} (${m})`)
          .join(", ")} de Fontsource. El diseño no depende de ella; para la tipografía exacta, ` +
        "vuelve a ejecutar `pnpm marca` con conexión o aporta brand.assets.og_image."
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
