export const prerender = false;
import type { APIRoute } from 'astro';

const TO = 'hello@anadobre.com';
const FROM = 'Ana Dobre <hello@anadobre.com>';

const FIELDS: [key: string, label: string][] = [
  ['name', 'Nume și prenume'],
  ['companie', 'Compania'],
  ['email', 'Email'],
  ['telefon', 'Telefon'],
  ['rol', 'Rol în firmă'],
  ['participanti', 'Participanți'],
  ['echipe', 'Echipe'],
  ['format', 'Format preferat'],
  ['instrumente', 'Instrumente AI folosite acum'],
  ['obiectiv', 'Ce vrea să rezolve trainingul'],
];
const REQUIRED = ['name', 'companie', 'email', 'obiectiv'];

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
  if (REQUIRED.some(key => !get(key)) || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(get('email'))) {
    return json({ error: 'Câmpuri lipsă sau invalide' }, 400);
  }

  const cfEnv = (locals as any).runtime?.env ?? {};
  const apiKey = cfEnv.RESEND_API_KEY || import.meta.env.RESEND_API_KEY;

  try {
    if (!apiKey) throw new Error('Resend API key not configured');
    await sendEmail(apiKey, {
      to: [TO],
      reply_to: get('email'), // Reply merge direct către cel care a cerut oferta
      subject: `Cerere ofertă training - ${get('companie').replace(/\s+/g, ' ').slice(0, 100)}`,
      text: FIELDS.map(([key, label]) => `${label}: ${get(key) || '-'}`).join('\n\n'),
    });

    // Confirmarea e secundară: dacă eșuează, cererea a ajuns deja la Ana
    try {
      await sendEmail(apiKey, {
        to: [get('email')],
        reply_to: TO,
        subject: 'Am primit cererea ta de ofertă pentru training',
        text: confirmationText(safeName(get('name'))),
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
