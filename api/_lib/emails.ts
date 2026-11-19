/**
 * Plantillas de correo. HTML con tablas y estilos en línea (lo único fiable en Gmail/Outlook/Apple Mail),
 * siempre acompañado de versión de texto plano.
 */
export interface Email { subject: string; text: string; html: string }

const C = {
  ink: '#131a2b', ink2: '#3d4659', muted: '#7a8193', line: '#e7e4dd', paper: '#f6f4ef', card: '#ffffff',
  sunken: '#f1eee7', accent: '#9f1d2c',
};
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Marco común: cabecera con la marca, tarjeta central y pie. */
function layout({ preheader, body, footer }: { preheader: string; body: string; footer: string }): string {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>WhatsHub</title>
</head>
<body style="margin:0;padding:0;background:${C.paper};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(preheader)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.paper};">
  <tr><td align="center" style="padding:40px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
      <tr><td align="center" style="padding:0 0 24px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td width="36" height="36" align="center" valign="middle" style="background:${C.ink};border-radius:10px;font-family:${SERIF};font-size:20px;line-height:36px;color:${C.paper};">W</td>
          <td style="padding-left:10px;font-family:${SERIF};font-size:21px;color:${C.ink};letter-spacing:-0.3px;">WhatsHub<span style="color:${C.accent};">.</span></td>
        </tr></table>
      </td></tr>
      <tr><td style="background:${C.card};border:1px solid ${C.line};border-radius:16px;padding:36px 32px;">
        ${body}
      </td></tr>
      <tr><td align="center" style="padding:24px 16px 0;font-family:${SANS};font-size:12px;line-height:18px;color:${C.muted};">
        ${footer}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

export function magicLinkEmail(o: { link: string; code: string; name?: string | null; ttlMin: number; appUrl: string; contactEmail?: string | null }): Email {
  const hello = o.name ? `Hola, ${o.name}` : 'Hola';
  const spaced = `${o.code.slice(0, 3)} ${o.code.slice(3)}`;
  const host = o.appUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');

  const text = [
    `${hello}:`,
    '',
    `Tu código: ${o.code}`,
    '',
    `O entra directamente con este enlace (caduca en ${o.ttlMin} min):`,
    o.link,
    '',
    'Si no has pedido este acceso, ignora este correo: nadie podrá entrar sin él.',
    '',
    ...(o.contactEmail ? [`¿Dudas? Escríbenos a ${o.contactEmail}`, ''] : []),
    `— WhatsHub · La porra del 29N · ${host}`,
  ].join('\n');

  const body = `
    <p style="margin:0 0 6px;font-family:${SANS};font-size:11px;font-weight:600;letter-spacing:1.6px;text-transform:uppercase;color:${C.muted};">Acceso a tu cuenta</p>
    <h1 style="margin:0 0 14px;font-family:${SERIF};font-size:26px;line-height:32px;font-weight:normal;color:${C.ink};">${esc(hello)}</h1>
    <p style="margin:0 0 28px;font-family:${SANS};font-size:15px;line-height:23px;color:${C.ink2};">
      Pulsa el botón para entrar en WhatsHub. No necesitas contraseña.
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center">
      <a href="${esc(o.link)}" target="_blank"
         style="display:inline-block;background:${C.ink};color:#ffffff;font-family:${SANS};font-size:15px;font-weight:600;line-height:20px;text-decoration:none;padding:14px 32px;border-radius:12px;">
        Entrar en WhatsHub
      </a>
    </td></tr></table>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:32px 0 0;">
      <tr>
        <td style="border-top:1px solid ${C.line};font-size:0;line-height:0;">&nbsp;</td>
      </tr>
    </table>
    <p style="margin:24px 0 10px;font-family:${SANS};font-size:13px;line-height:20px;color:${C.ink2};text-align:center;">
      ¿Estás en otro dispositivo? Escribe este código en la app:
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center">
      <div style="display:inline-block;background:${C.sunken};border-radius:12px;padding:14px 22px;font-family:'SF Mono',Menlo,Consolas,monospace;font-size:30px;line-height:34px;font-weight:600;letter-spacing:6px;color:${C.ink};">${esc(spaced)}</div>
    </td></tr></table>
    <p style="margin:12px 0 0;font-family:${SANS};font-size:12px;line-height:18px;color:${C.muted};text-align:center;">
      El enlace y el código caducan en ${o.ttlMin} minutos y solo sirven una vez.
    </p>`;

  const footer = `
    Si no has pedido este acceso, ignora este correo: nadie podrá entrar sin él.<br>
    ¿El botón no funciona? Copia este enlace en el navegador:<br>
    <a href="${esc(o.link)}" style="color:${C.ink2};word-break:break-all;">${esc(o.link)}</a>
    <br><br>
    ${o.contactEmail ? `¿Dudas? Escríbenos a <a href="mailto:${esc(o.contactEmail)}" style="color:${C.ink2};">${esc(o.contactEmail)}</a><br>` : ''}
    WhatsHub · La porra del 29N`;

  return {
    subject: `${o.code} es tu código de acceso a WhatsHub`,
    text,
    html: layout({ preheader: `Tu código es ${o.code}. Caduca en ${o.ttlMin} minutos.`, body, footer }),
  };
}
