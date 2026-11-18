import { esc } from './emails';

export interface Meta { title: string; description: string; url: string; image: string }

/** Bloque de etiquetas SEO / Open Graph / Twitter (WhatsApp, Telegram, X, Facebook… leen og:*). */
export function metaTags(m: Meta): string {
  const t = esc(m.title), d = esc(m.description), u = esc(m.url), i = esc(m.image);
  return [
    `<title>${t}</title>`,
    `<meta name="description" content="${d}" />`,
    `<link rel="canonical" href="${u}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="WhatsHub" />`,
    `<meta property="og:locale" content="es_ES" />`,
    `<meta property="og:url" content="${u}" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:image" content="${i}" />`,
    `<meta property="og:image:secure_url" content="${i}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="WhatsHub · La porra de las generales del 29N" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${t}" />`,
    `<meta name="twitter:description" content="${d}" />`,
    `<meta name="twitter:image" content="${i}" />`,
  ].join('\n    ');
}

/**
 * Sustituye las etiquetas SEO del index.html de la SPA por las de `m`, manteniendo el resto intacto
 * (la app arranca igual; solo cambia lo que leen los rastreadores al compartir el enlace).
 */
export function injectMeta(indexHtml: string, m: Meta): string {
  const cleaned = indexHtml
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+(?:name|property)="(?:description|og:[^"]+|twitter:[^"]+)"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '');
  return cleaned.replace(/<head>/i, `<head>\n    ${metaTags(m)}`);
}

/** Página mínima si no se pudo leer el index.html: metadatos + salto a la ruta equivalente de la SPA. */
export function fallbackPage(m: Meta, spaPath: string): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8" />
    ${metaTags(m)}
    <meta http-equiv="refresh" content="0; url=${esc(spaPath)}" />
  </head><body><a href="${esc(spaPath)}">Abrir la invitación en WhatsHub</a></body></html>`;
}
