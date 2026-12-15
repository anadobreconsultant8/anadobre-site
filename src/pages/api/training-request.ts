export const prerender = false;
import type { APIRoute } from 'astro';

const TO = 'hello@anadobre.com';
const FROM = 'Ana Dobre <hello@anadobre.com>';

// Tipurile de training acceptate (aceleași valori ca în formularul din /traininguri-companii)
const TRAINING_TYPES: Record<string, string> = {
  ai_literacy: 'Alfabetizare AI (AI Literacy)',
  ai_marketing: 'AI și automatizări în marketing și vânzări',
  undecided: 'Ambele / nu este încă sigur(ă)',
};

const FIELDS: [key: string, label: string][] = [
  ['training_type', 'Tip de training'],
  ['name', 'Nume și prenume'],
  ['companie', 'Compania'],
  ['email', 'Email'],
  ['telefon', 'Telefon'],
  ['rol', 'Rol în firmă'],
  ['participanti', 'Participanți'],
  ['echipe', 'Departamente'],
  ['format', 'Format preferat'],
  ['instrumente', 'Instrumente AI folosite acum'],
  ['obiectiv', 'Ce ar vrea să învețe echipa / situații de abordat'],
];
const REQUIRED = ['training_type', 'name', 'companie', 'email', 'obiectiv'];

// Numele e scris de vizitator și ajunge la adresa completată de el: acceptăm
// doar ceva ce arată a nume, ca formularul să nu poată trimite spam altora.
const safeName = (name: string) =>
  name.length <= 60 && /^[\p{L}\p{M}][\p{L}\p{M} '’.-]*$/u.test(name) && !/\.\S/.test(name) ? name.replace(/\s+/g, ' ') : '';

const confirmationText = (name: string) => `${name ? `Bună, ${name},` : 'Bună,'}

Am primit cererea ta de ofertă pentru training. Revin în scurt timp cu un email, pentru a stabili discuția de 30 de minute, pe baza căreia voi construi oferta.

Dacă între timp vrei să adaugi alte informații la cele trimise prin formular, am rugămintea să răspunzi direct la acest email, cu informațiile respective.

Mulțumesc.

Numai bine,
Ana Dobre
Consultant și trainer Automatizări și AI în marketing
anadobre.com
0722650689
hello@anadobre.com`;

const UNSUBSCRIBE = 'mailto:hello@anadobre.com?subject=Dezabonare';
const FOOTER = [
  'PFA Dobre N. Ana-Daniela · județul Argeș',
  'Ai primit acest email pentru că ai completat un formular pe anadobre.com.',
];

// Aceeași confirmare, în HTML, plus subsolul gri deschis cu dezabonare
const confirmationHtml = (text: string) => {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const paragraphs = escaped
    .split('\n\n')
    .map(par => `<p style="margin: 0 0 16px;">${par.replace(/\n/g, '<br>')}</p>`)
    .join('\n');
  return `<!DOCTYPE html>
<html lang="ro">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin: 0; padding: 24px; background: #ffffff; font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 1.6; color: #1A1A2E;">
<div style="max-width: 600px;">
${paragraphs}
<p style="margin: 32px 0 0; padding-top: 16px; border-top: 1px solid #E5E7EB; font-size: 12px; line-height: 1.6; color: #9CA3AF;">
${FOOTER.join('<br>\n')}<br>
<a href="${UNSUBSCRIBE}" style="color: #9CA3AF; text-decoration: underline;">Dezabonează-te</a>
</p>
</div>
</body>
</html>`;
};

async function sendEmail(apiKey: string, email: Record<string, unknown>) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, ...email }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export const POST: APIRoute = async ({ request, locals }) => {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Cerere invalidă' }, 400);
  }
  if (!body || typeof body !== 'object') return json({ error: 'Cerere invalidă' }, 400);

  // Honeypot: câmp ascuns, completat doar de boți
  if (body.website) return json({ success: true }, 200);

  const get = (key: string) => (typeof body[key] === 'string' ? (body[key] as string).trim().slice(0, 5000) : '');
  if (
    REQUIRED.some(key => !get(key)) ||
    !Object.hasOwn(TRAINING_TYPES, get('training_type')) ||
    !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(get('email'))
  ) {
    return json({ error: 'Câmpuri lipsă sau invalide' }, 400);
  }

  const cfEnv = (locals as any).runtime?.env ?? {};
  const apiKey = cfEnv.RESEND_API_KEY || import.meta.env.RESEND_API_KEY;

  try {
    if (!apiKey) throw new Error('Resend API key not configured');
    await sendEmail(apiKey, {
      to: [TO],
      reply_to: get('email'), // Reply merge direct către cel care a cerut oferta
      subject: `Cerere ofertă training (${TRAINING_TYPES[get('training_type')]}) - ${get('companie').replace(/\s+/g, ' ').slice(0, 100)}`,
      text: FIELDS.map(([key, label]) => {
        const value = key === 'training_type' ? TRAINING_TYPES[get(key)] : get(key);
        return `${label}: ${value || '-'}`;
      }).join('\n\n'),
    });

    // Confirmarea e secundară: dacă eșuează, cererea a ajuns deja la Ana
    try {
      const text = confirmationText(safeName(get('name')));
      await sendEmail(apiKey, {
        to: [get('email')],
        reply_to: TO,
        subject: 'Am primit cererea ta de ofertă pentru training',
        text: `${text}\n\n--\n${FOOTER.join('\n')}\nDezabonează-te: ${UNSUBSCRIBE}`,
        html: confirmationHtml(text),
        headers: { 'List-Unsubscribe': `<${UNSUBSCRIBE}>` },
      });
    } catch (error) {
      console.error('[training-request] confirmation error:', error instanceof Error ? error.message : error);
    }

    return json({ success: true }, 200);
  } catch (error) {
    console.error('[training-request] error:', error instanceof Error ? error.message : error);
    return json({ error: 'Emailul nu a putut fi trimis' }, 500);
  }
};
