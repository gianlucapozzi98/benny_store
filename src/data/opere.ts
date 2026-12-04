// Le opere della galleria. L'elenco sta in opere.json, le immagini in src/assets/opere/<slug>.jpg.
// Il titolare aggiunge, modifica e toglie le opere dalla pagina /gestione: ogni salvataggio
// aggiorna questi due posti su GitHub e Vercel ripubblica il sito da solo (1–2 minuti).
//
// Le prime quindici opere hanno titoli DESCRITTIVI scelti da noi, non i titoli d'autore.
import type { ImageMetadata } from 'astro';
import elenco from './opere.json';
import { categorie, eArte, type Categoria } from './categorie';

export { categorie, eArte, type Categoria };

export type Voce = {
  slug: string;
  titolo: string;
  categoria: Categoria;
  /** Solo ciò che si vede nella foto o che dice il titolare (supporto, firma, numerazione). */
  supporto: string;
  descrizione: string;
  alt: string;
  /** colore dominante dell'opera, per la "parete" dietro */
  accento: string;
  /** quando il titolare l'ha caricata da /gestione (ISO); le prime quindici non ce l'hanno */
  aggiunta?: string;
};

const voci = elenco as Voce[];

const immagini = import.meta.glob<{ default: ImageMetadata }>('../assets/opere/*.jpg', { eager: true });

/** Mescola due colori esadecimali (t = quota del secondo). */
function mescola(a: string, b: string, t: number) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

// Un'opera senza immagine viene saltata (con un avviso nel build) invece di bloccare il sito intero.
const conImmagine = voci.filter((v) => {
  const presente = Boolean(immagini[`../assets/opere/${v.slug}.jpg`]);
  if (!presente) console.warn(`[opere] Immagine mancante per "${v.slug}": l'opera non viene pubblicata.`);
  return presente;
});

/** Il "reparto": le opere d'arte stanno tutte insieme, oggettistica e abbigliamento hanno la loro pagina */
const repartoDi = (c: Categoria) => (eArte(c) ? 'arte' : c);
const contatori: Record<string, number> = {};

export const opere = conImmagine.map((v) => {
  const img = immagini[`../assets/opere/${v.slug}.jpg`]!.default;
  const accento = /^#[0-9a-f]{6}$/i.test(v.accento) ? v.accento : '#8a6f4d';
  const reparto = repartoDi(v.categoria);
  contatori[reparto] = (contatori[reparto] ?? 0) + 1;
  return {
    ...v,
    /** numero da catalogo, dentro il suo reparto */
    numero: String(contatori[reparto]).padStart(2, '0'),
    reparto,
    img,
    accento,
    /** la "parete" dietro l'opera: il suo colore, abbassato verso l'antracite */
    fondo: mescola(accento, '#111113', 0.62),
    orizzontale: img.width > img.height * 1.08,
    /** opera della galleria (true) o articolo del negozio (false) */
    arte: eArte(v.categoria),
  };
});

export type Opera = (typeof opere)[number];

/** Prende le opere scelte; se il titolare ne ha tolta qualcuna, completa con le altre. */
function scegli(slug: string[], quante: number, escluse: Opera[] = []) {
  const scelte = slug.map((s) => soloArte.find((o) => o.slug === s)).filter((o): o is Opera => !!o);
  for (const o of soloArte) {
    if (scelte.length >= quante) break;
    if (!scelte.includes(o) && !escluse.includes(o)) scelte.push(o);
  }
  return scelte.slice(0, quante);
}

/** Solo le opere d'arte: collezione, sala d'ingresso e manifesto non mostrano oggetti e abbigliamento */
export const soloArte = opere.filter((o) => o.arte);

/** I pezzi dello stesso reparto (per numerazione e precedente/successiva) */
export const delReparto = (o: Opera) => opere.filter((x) => x.reparto === o.reparto);

/** Le opere caricate dal titolare, dalla più recente */
const nuoveArrivate = soloArte
  .filter((o) => o.aggiunta)
  .sort((a, b) => b.aggiunta!.localeCompare(a.aggiunta!))
  .map((o) => o.slug);

/** Le cinque opere della sala d'ingresso: prima le ultime caricate da /gestione,
 *  poi (finché non bastano) quelle scelte da noi. Così la sala è sempre aggiornata. */
export const inEvidenza = scegli(
  [...nuoveArrivate, 'ombrello-rosso', 'ritratto-in-giallo', 'manifesti-strappati', 'sguardo-in-alto', 'cupola-e-simboli'],
  5,
);

/** Le tre opere che compaiono dentro le parole del manifesto */
export const nelTesto = scegli(['gocce', 'il-chitarrista', 'volto-rosa'], 3, inEvidenza);
