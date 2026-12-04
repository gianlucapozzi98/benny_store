// Il "motore" della pagina /gestione: accesso con password e salvataggio delle opere su GitHub.
// Ogni modifica diventa UN commit sul branch del sito (immagine + opere.json insieme):
// Vercel se ne accorge e ripubblica il sito da solo.
//
// Variabili d'ambiente (Vercel → Project → Settings → Environment Variables, ambiente Production):
//   GESTIONE_PASSWORD  la password che usa il titolare (almeno 8 caratteri)
//   GITHUB_TOKEN       token "fine-grained" con permesso Contents: Read and write SOLO su questo repository
//   GITHUB_REPO        facoltativa, predefinita gianlucapozzi98/benny_store
//   GITHUB_BRANCH      facoltativa, predefinita main (il branch che Vercel pubblica in produzione)
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { APIContext } from 'astro';
import type { Categoria, Voce } from '../data/opere';

export const CATEGORIE: Categoria[] = ['pop', 'grafiche', 'materico', 'classico'];
const ELENCO = 'src/data/opere.json';
const CARTELLA_IMG = 'src/assets/opere';
const COOKIE = 'bs_gestione';
const DURATA_ACCESSO = 60 * 60 * 24 * 30; // 30 giorni, così non deve rifare l'accesso ogni volta
export const FOTO_MAX = 4 * 1024 * 1024; // le funzioni Vercel accettano al massimo 4,5 MB per richiesta

const env = (k: string) => process.env[k]?.trim() || undefined;
const repo = () => env('GITHUB_REPO') ?? 'gianlucapozzi98/benny_store';
const branch = () => env('GITHUB_BRANCH') ?? 'main';

export class ErroreGestione extends Error {
  stato: number;
  constructor(stato: number, messaggio: string) {
    super(messaggio);
    this.stato = stato;
  }
}

export const json = (dati: unknown, stato = 200) =>
  new Response(JSON.stringify(dati), {
    status: stato,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

/** Trasforma qualunque errore in una risposta con un messaggio comprensibile per il titolare. */
export async function gestisci(fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ErroreGestione) return json({ errore: e.message }, e.stato);
    console.error('[gestione]', e);
    return json({ errore: 'Qualcosa è andato storto. Riprova tra un minuto; se continua, avvisa chi cura il sito.' }, 500);
  }
}

// ——— Accesso ———

function password() {
  const p = env('GESTIONE_PASSWORD');
  if (!p || p.length < 8) throw new ErroreGestione(503, 'La pagina di gestione non è ancora attiva: manca la password (GESTIONE_PASSWORD) su Vercel.');
  return p;
}

const firma = (scadenza: number) => createHmac('sha256', password()).update(`gestione:${scadenza}`).digest('hex');

const uguali = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// Freno ai tentativi a caso: per ogni istanza della funzione, massimo 10 password sbagliate ogni 15 minuti per IP.
const tentativi = new Map<string, { n: number; da: number }>();

export async function accedi(ctx: APIContext, provata: string) {
  const ip = ctx.clientAddress ?? 'sconosciuto';
  const t = tentativi.get(ip);
  const ora = Date.now();
  if (t && ora - t.da < 15 * 60_000 && t.n >= 10) throw new ErroreGestione(429, 'Troppi tentativi. Riprova tra un quarto d’ora.');
  if (!uguali(provata, password())) {
    tentativi.set(ip, t && ora - t.da < 15 * 60_000 ? { n: t.n + 1, da: t.da } : { n: 1, da: ora });
    await new Promise((r) => setTimeout(r, 800));
    throw new ErroreGestione(401, 'Password sbagliata.');
  }
  tentativi.delete(ip);
  const scadenza = Math.floor(ora / 1000) + DURATA_ACCESSO;
  ctx.cookies.set(COOKIE, `${scadenza}.${firma(scadenza)}`, {
    httpOnly: true, secure: import.meta.env.PROD, sameSite: 'strict', path: '/api/gestione', maxAge: DURATA_ACCESSO,
  });
}

export const esci = (ctx: APIContext) => ctx.cookies.delete(COOKIE, { path: '/api/gestione' });

export function entrato(ctx: APIContext) {
  const [s, f] = (ctx.cookies.get(COOKIE)?.value ?? '').split('.');
  const scadenza = Number(s);
  return Boolean(f && scadenza > Date.now() / 1000 && uguali(f, firma(scadenza)));
}

/** Da chiamare all'inizio di ogni richiesta che modifica qualcosa. */
export function richiediAccesso(ctx: APIContext) {
  if (!entrato(ctx)) throw new ErroreGestione(401, 'Accesso scaduto: inserisci di nuovo la password.');
  // le modifiche devono partire dalla pagina del sito, non da altri siti
  const origine = ctx.request.headers.get('origin');
  if (ctx.request.method !== 'GET' && origine && origine !== ctx.url.origin)
    throw new ErroreGestione(403, 'Richiesta non consentita.');
}

// ——— GitHub ———

async function gh<T = any>(percorso: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = env('GITHUB_TOKEN');
  if (!token) throw new ErroreGestione(503, 'La pagina di gestione non è ancora attiva: manca il collegamento a GitHub (GITHUB_TOKEN) su Vercel.');
  const r = await fetch(`https://api.github.com/repos/${repo()}${percorso}`, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'benny-store-gestione',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  if (!r.ok) {
    const testo = await r.text();
    const err = new ErroreGestione(r.status === 401 || r.status === 403 ? 503 : 502,
      r.status === 401 || r.status === 403
        ? 'Il collegamento a GitHub non funziona (token scaduto o senza permessi). Avvisa chi cura il sito.'
        : 'GitHub non risponde come dovrebbe. Riprova tra un minuto.');
    (err as any).github = { stato: r.status, testo };
    console.error('[gestione] GitHub', r.status, percorso, testo.slice(0, 300));
    throw err;
  }
  return r.json() as Promise<T>;
}

async function leggiElencoA(commit: string): Promise<Voce[]> {
  const f = await gh<{ content: string }>(`/contents/${ELENCO}?ref=${commit}`);
  return JSON.parse(Buffer.from(f.content, 'base64').toString('utf8'));
}

/** L'elenco com'è ADESSO su GitHub (può essere più nuovo del sito pubblicato, che impiega 1–2 minuti). */
export async function leggiElenco() {
  const ref = await gh<{ object: { sha: string } }>(`/git/ref/heads/${branch()}`);
  return leggiElencoA(ref.object.sha);
}

type Modifica = (elenco: Voce[]) => {
  elenco: Voce[];
  /** percorso → contenuto (Buffer) oppure null per cancellarlo */
  file?: Record<string, Buffer | null>;
  messaggio: string;
};

/** Legge l'elenco, applica la modifica e la salva in un unico commit. Se nel frattempo è arrivato
 *  un altro salvataggio, rilegge e riprova (fino a 3 volte), così non si perde niente. */
export async function salva(modifica: Modifica) {
  for (let prova = 0; prova < 3; prova++) {
    const ref = await gh<{ object: { sha: string } }>(`/git/ref/heads/${branch()}`);
    const padre = ref.object.sha;
    const commitPadre = await gh<{ tree: { sha: string } }>(`/git/commits/${padre}`);
    const { elenco, file = {}, messaggio } = modifica(await leggiElencoA(padre));

    const voci: { path: string; mode: '100644'; type: 'blob'; sha: string | null }[] = [];
    for (const [path, contenuto] of Object.entries(file)) {
      if (contenuto === null) { voci.push({ path, mode: '100644', type: 'blob', sha: null }); continue; }
      const blob = await gh<{ sha: string }>('/git/blobs', { method: 'POST', body: { content: contenuto.toString('base64'), encoding: 'base64' } });
      voci.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const blobElenco = await gh<{ sha: string }>('/git/blobs', {
      method: 'POST', body: { content: JSON.stringify(elenco, null, 2) + '\n', encoding: 'utf-8' },
    });
    voci.push({ path: ELENCO, mode: '100644', type: 'blob', sha: blobElenco.sha });

    const albero = await gh<{ sha: string }>('/git/trees', { method: 'POST', body: { base_tree: commitPadre.tree.sha, tree: voci } });
    const commit = await gh<{ sha: string }>('/git/commits', {
      method: 'POST',
      body: { message: `${messaggio}\n\nDalla pagina /gestione del sito.`, tree: albero.sha, parents: [padre] },
    });
    try {
      await gh(`/git/refs/heads/${branch()}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
      return elenco;
    } catch (e: any) {
      if (e?.github?.stato === 422 && prova < 2) continue; // il branch è andato avanti: riprova da capo
      throw e;
    }
  }
  throw new ErroreGestione(409, 'Il sito era occupato con un altro salvataggio. Riprova.');
}

// ——— Opere ———

export const percorsoImmagine = (slug: string) => `${CARTELLA_IMG}/${slug}.jpg`;

/** "L'ombrello rosso!" → "l-ombrello-rosso", unico nell'elenco */
export function creaSlug(titolo: string, elenco: Voce[]) {
  const base = titolo.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'opera';
  let slug = base;
  for (let n = 2; elenco.some((o) => o.slug === slug); n++) slug = `${base}-${n}`;
  return slug;
}

const testo = (v: FormDataEntryValue | null, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Legge e controlla i campi del modulo. */
export function leggiCampi(dati: FormData) {
  const titolo = testo(dati.get('titolo'), 80);
  const categoria = testo(dati.get('categoria'), 20) as Categoria;
  const supporto = testo(dati.get('supporto'), 140);
  const descrizione = testo(dati.get('descrizione'), 600);
  const accento = testo(dati.get('accento'), 7);
  if (!titolo) throw new ErroreGestione(400, 'Scrivi un titolo per l’opera.');
  if (!CATEGORIE.includes(categoria)) throw new ErroreGestione(400, 'Scegli la sezione dell’opera.');
  return { titolo, categoria, supporto, descrizione, accento: /^#[0-9a-f]{6}$/i.test(accento) ? accento.toLowerCase() : '' };
}

/** Testo alternativo per chi usa un lettore di schermo: la descrizione, oppure il titolo. */
export const creaAlt = (titolo: string, descrizione: string) =>
  descrizione ? descrizione.split(/(?<=[.!?])\s/)[0].slice(0, 160) : `Opera “${titolo}”`;

/** La foto arriva già ridimensionata dal telefono; qui controlliamo che sia davvero un JPEG e non troppo grande. */
export async function leggiFoto(dati: FormData, obbligatoria: boolean) {
  const f = dati.get('foto');
  if (!(f instanceof File) || f.size === 0) {
    if (obbligatoria) throw new ErroreGestione(400, 'Aggiungi la foto dell’opera.');
    return null;
  }
  if (f.size > FOTO_MAX) throw new ErroreGestione(413, 'La foto è troppo grande. Riprova: la pagina la rimpicciolisce da sola.');
  const buf = Buffer.from(await f.arrayBuffer());
  if (!(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) throw new ErroreGestione(400, 'Il file non è una foto JPEG valida.');
  return buf;
}
