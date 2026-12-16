/**
 * The one look for every MyAlárinà email: a white card on a soft neutral page. The top of the card
 * is a blush band holding the app-icon logo and a small label pill; under it, a centred title, the
 * code or button as the one focus, the details, and a quiet footer.
 *
 * Built for email clients, not browsers:
 * - tables and inline styles only;
 * - the logo travels inside the email as an inline image (`cid:`), so it shows without loading
 *   anything from the web. If an app hides it, the wordmark under it still says who it's from;
 * - a bulletproof button (the coloured cell is the button, so Outlook keeps it);
 * - a dark-mode block for the clients that honour it (Apple Mail, iOS); Gmail keeps the light one.
 *
 * Everything passed in is plain text and escaped here. Discretion rules still apply (CLAUDE.md
 * §6.12): the preheader shows in inbox previews like a lock screen.
 */

/** Content-ID of the inline logo the email provider attaches to every email. */
export const EMAIL_LOGO_CID = 'logo@alarina';

export interface EmailLayout {
  /** Hidden inbox-preview line. Discreet. */
  preheader: string;
  /** Small label in a pill above the title, e.g. "Sign-in code". */
  eyebrow: string;
  title: string;
  /** Paragraphs of plain text. */
  body: string[];
  /** A one-time code, shown large and copyable. */
  code?: string;
  /** Line under the code, e.g. "Expires in 10 minutes". */
  codeNote?: string;
  button?: { label: string; href: string };
  /** A tinted box for the one thing to keep in mind (security, privacy). */
  note?: string;
  /** Why they got this email; shown in the footer. */
  footer?: string;
}

const C = {
  page: '#F3F2F4',
  card: '#FFFFFF',
  line: '#ECEAEE',
  band: '#FFF1F0',
  ink: '#16121C',
  body: '#48474D',
  muted: '#8A8990',
  faint: '#B4B3B9',
  coral: '#F2454B',
  coralText: '#D3313A', // coral dark enough for small text on white (WCAG AA)
  noteBg: '#F7F6F8',
};

const FONT =
  "-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif";
const DISPLAY =
  "-apple-system,BlinkMacSystemFont,'SF Pro Display','Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif";
const MONO = "'SF Mono',SFMono-Regular,ui-monospace,Menlo,Consolas,'Roboto Mono',monospace";

export const escapeEmailHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const esc = escapeEmailHtml;

export function emailHtml(e: EmailLayout): string {
  const paragraphs = e.body
    .map(
      (p) =>
        `<tr><td class="a-body" align="center" style="padding:0 8px 12px;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.body};text-align:center">${esc(p)}</td></tr>`,
    )
    .join('');

  const code = e.code
    ? `<tr><td align="center" style="padding:4px 0 24px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>
<td class="a-code" align="center" style="background:${C.card};border:1.5px dashed #F5A3A6;border-radius:18px;padding:20px 30px 18px">
<div class="a-ink" style="font-family:${MONO};font-size:40px;line-height:1;font-weight:700;letter-spacing:12px;color:${C.ink};padding-left:12px">${esc(e.code)}</div>
${e.codeNote ? `<div class="a-coral" style="padding-top:12px;font-family:${FONT};font-size:13px;line-height:1.4;font-weight:700;color:${C.coralText}">${esc(e.codeNote)}</div>` : ''}
</td></tr></table></td></tr>`
    : '';

  const button = e.button
    ? `<tr><td align="center" style="padding:10px 0 6px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>
<td align="center" bgcolor="${C.coral}" style="border-radius:999px;background:${C.coral};box-shadow:0 6px 18px rgba(242,69,75,0.28)">
<a class="a-btn" href="${esc(e.button.href)}" target="_blank" style="display:inline-block;padding:16px 36px;font-family:${FONT};font-size:16px;line-height:1;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:999px">${esc(e.button.label)}&nbsp;&nbsp;&rarr;</a>
</td></tr></table></td></tr>
<tr><td align="center" style="padding:14px 8px 0;font-family:${FONT};font-size:12px;line-height:1.5;color:${C.muted};text-align:center">Or copy this link: <a href="${esc(e.button.href)}" target="_blank" style="color:${C.coralText};text-decoration:none;word-break:break-all">${esc(e.button.href)}</a></td></tr>`
    : '';

  const note = e.note
    ? `<tr><td style="padding:22px 0 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td class="a-note" style="background:${C.noteBg};border-radius:14px;padding:14px 16px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="top" style="padding:1px 10px 0 0;font-family:${FONT};font-size:12px;line-height:1.7;color:${C.coral}">&#9679;</td>
<td class="a-body" style="font-family:${FONT};font-size:13px;line-height:1.55;color:${C.body}">${esc(e.note)}</td>
</tr></table>
</td></tr></table></td></tr>`
    : '';

  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(e.title)}</title>
<style>
  a { color: ${C.coralText}; }
  @media (max-width: 520px) {
    .a-pad { padding-left: 22px !important; padding-right: 22px !important; }
    .a-title { font-size: 25px !important; }
  }
  @media (prefers-color-scheme: dark) {
    .a-page { background: #000000 !important; }
    .a-card { background: #1C1C1E !important; border-color: #2C2C2E !important; }
    .a-band { background: #2A1A1C !important; }
    .a-pill { background: #1C1C1E !important; }
    .a-ink, .a-title, .a-word { color: #F5F5F7 !important; }
    .a-body { color: #D1D1D6 !important; }
    .a-code { background: #1C1C1E !important; border-color: #6B2E31 !important; }
    .a-note { background: #2C2C2E !important; }
    .a-coral, a { color: #FF6B70 !important; }
    a.a-btn { color: #FFFFFF !important; }
  }
</style>
</head>
<body class="a-page" style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${esc(e.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" class="a-page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page}">
<tr><td align="center" style="padding:36px 14px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px">

<tr><td class="a-card" style="background:${C.card};border:1px solid ${C.line};border-radius:28px;overflow:hidden">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">

<tr><td class="a-band" align="center" style="background:${C.band};padding:34px 24px 26px;border-radius:27px 27px 0 0">
<img src="cid:${EMAIL_LOGO_CID}" width="60" height="60" alt="" style="display:block;width:60px;height:60px;border:0;border-radius:15px;margin:0 auto">
<div class="a-word" style="padding-top:12px;font-family:${DISPLAY};font-size:19px;line-height:1;font-weight:800;letter-spacing:-0.3px;color:${C.ink}">MyAl&aacute;rin&agrave;</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin-top:16px"><tr>
<td class="a-pill a-coral" style="background:${C.card};border-radius:999px;padding:7px 14px;font-family:${FONT};font-size:11px;line-height:1;font-weight:800;letter-spacing:1.3px;text-transform:uppercase;color:${C.coralText}">${esc(e.eyebrow)}</td>
</tr></table>
</td></tr>

<tr><td class="a-pad" style="padding:30px 40px 34px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td class="a-title" align="center" style="padding:0 0 14px;font-family:${DISPLAY};font-size:28px;line-height:1.2;font-weight:800;letter-spacing:-0.6px;color:${C.ink};text-align:center">${esc(e.title)}</td></tr>
${code}${paragraphs}${button}${note}
</table>
</td></tr>

</table>
</td></tr>

<tr><td align="center" style="padding:26px 16px 0;font-family:${FONT};font-size:12px;line-height:1.7;color:${C.muted};text-align:center">
${e.footer ? `${esc(e.footer)}<br>` : ''}<span style="font-weight:600">Private by default. Trusted by design.</span><br>
<span style="color:${C.faint}">MyAl&aacute;rin&agrave; &middot; Lagos, Nigeria</span>
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;
}
