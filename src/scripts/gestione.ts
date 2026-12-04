// La pagina /gestione nel browser: accesso, elenco, modulo con ritaglio della foto, attesa della pubblicazione.
// La foto viene ritagliata e rimpicciolita QUI (max 2000 px, JPEG): al server arriva leggera.

type Opera = { slug: string; titolo: string; categoria: string; supporto: string; descrizione: string; accento: string };

const LATO_MAX = 2000;
import { categorie } from '../data/categorie';
const NOMI: Record<string, string> = Object.fromEntries(Object.entries(categorie).map(([k, c]) => [k, c.nome]));

const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector<T>(sel)! as T;

async function api<T = any>(percorso: string, init: RequestInit = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/gestione/${percorso}`, { credentials: 'same-origin', cache: 'no-store', ...init });
  } catch {
    throw new Error('Connessione assente. Controlla internet e riprova.');
  }
  const dati = await r.json().catch(() => ({}));
  if (r.status === 401 && percorso !== 'accesso') { mostra('accesso'); }
  if (!r.ok) throw new Error(dati.errore ?? 'Qualcosa è andato storto. Riprova.');
  return dati as T;
}

function mostra(vista: 'accesso' | 'elenco' | 'modulo' | 'esito') {
  document.querySelectorAll<HTMLElement>('[data-vista]').forEach((s) => (s.hidden = s.dataset.vista !== vista));
  $('[data-esci]').hidden = vista === 'accesso';
  window.scrollTo({ top: 0 });
  const primo = $(`[data-vista="${vista}"]`).querySelector<HTMLElement>('input:not([type=file]), button');
  if (vista === 'accesso') primo?.focus();
}

// ——— Ritaglio della foto ———

class Ritaglio {
  sorgente: HTMLCanvasElement | null = null; // la foto (già ruotata) a piena risoluzione, max 4000 px
  box = { x: 0, y: 0, w: 1, h: 1 }; // in frazioni della foto
  constructor(private area: HTMLElement, private tela: HTMLCanvasElement, private el: HTMLElement) {
    this.trascinamenti();
  }

  async carica(file: File) {
    let img: CanvasImageSource & { width: number; height: number };
    try {
      img = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      img = await new Promise<HTMLImageElement>((ok, ko) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = () => ko(new Error('Questa foto non si apre. Prova a sceglierne un’altra o a scattarla di nuovo.'));
        i.src = URL.createObjectURL(file);
      });
    }
    const s = Math.min(1, 4000 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    this.sorgente = c;
    // proposta iniziale: un po' di margine tolto, il quadro di solito è al centro
    this.box = { x: 0.06, y: 0.06, w: 0.88, h: 0.88 };
    this.disegna();
  }

  ruota() {
    if (!this.sorgente) return;
    const s = this.sorgente, c = document.createElement('canvas');
    c.width = s.height; c.height = s.width;
    const g = c.getContext('2d')!;
    g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(s, 0, 0);
    const b = this.box;
    this.box = { x: 1 - b.y - b.h, y: b.x, w: b.h, h: b.w };
    this.sorgente = c;
    this.disegna();
  }

  tutta() { this.box = { x: 0, y: 0, w: 1, h: 1 }; this.posiziona(); }

  disegna() {
    const s = this.sorgente!;
    const lato = Math.min(1200, Math.max(s.width, s.height));
    const k = lato / Math.max(s.width, s.height);
    this.tela.width = Math.round(s.width * k); this.tela.height = Math.round(s.height * k);
    this.tela.getContext('2d')!.drawImage(s, 0, 0, this.tela.width, this.tela.height);
    this.posiziona();
  }

  posiziona() {
    const { x, y, w, h } = this.box;
    Object.assign(this.el.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
  }

  trascinamenti() {
    const MIN = 0.08;
    let modo = '', inizio = { px: 0, py: 0, box: this.box };
    this.area.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement;
      modo = t.dataset.m ?? (t === this.el ? 'sposta' : '');
      if (!modo) return;
      e.preventDefault();
      this.area.setPointerCapture(e.pointerId);
      inizio = { px: e.clientX, py: e.clientY, box: { ...this.box } };
    });
    this.area.addEventListener('pointermove', (e) => {
      if (!modo) return;
      const r = this.area.getBoundingClientRect();
      const dx = (e.clientX - inizio.px) / r.width, dy = (e.clientY - inizio.py) / r.height;
      const b = { ...inizio.box };
      const lim = (v: number, a: number, z: number) => Math.min(z, Math.max(a, v));
      if (modo === 'sposta') {
        b.x = lim(b.x + dx, 0, 1 - b.w); b.y = lim(b.y + dy, 0, 1 - b.h);
      } else {
        let x1 = b.x, y1 = b.y, x2 = b.x + b.w, y2 = b.y + b.h;
        if (modo.includes('w')) x1 = lim(x1 + dx, 0, x2 - MIN);
        if (modo.includes('e')) x2 = lim(x2 + dx, x1 + MIN, 1);
        if (modo.includes('n')) y1 = lim(y1 + dy, 0, y2 - MIN);
        if (modo.includes('s')) y2 = lim(y2 + dy, y1 + MIN, 1);
        Object.assign(b, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
      }
      this.box = b;
      this.posiziona();
    });
    const fine = () => (modo = '');
    this.area.addEventListener('pointerup', fine);
    this.area.addEventListener('pointercancel', fine);
  }

  /** La foto ritagliata come JPEG (max 2000 px) più il suo colore dominante. */
  async esporta(): Promise<{ foto: Blob; accento: string }> {
    const s = this.sorgente!;
    const sx = this.box.x * s.width, sy = this.box.y * s.height, sw = this.box.w * s.width, sh = this.box.h * s.height;
    const k = Math.min(1, LATO_MAX / Math.max(sw, sh));
    const c = document.createElement('canvas');
    c.width = Math.round(sw * k); c.height = Math.round(sh * k);
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(s, sx, sy, sw, sh, 0, 0, c.width, c.height);
    let qualita = 0.86, foto: Blob | null = null;
    do {
      foto = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', qualita));
      qualita -= 0.12;
    } while (foto && foto.size > 3.5 * 1024 * 1024 && qualita > 0.4);
    if (!foto) throw new Error('Non riesco a preparare la foto. Riprova.');
    return { foto, accento: coloreDominante(c) };
  }
}

/** Il colore più "vivo" e presente dell'opera: diventa la parete dietro il quadro sul sito. */
function coloreDominante(c: HTMLCanvasElement) {
  const p = document.createElement('canvas');
  p.width = p.height = 48;
  const g = p.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(c, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data;
  const gruppi = Array.from({ length: 12 }, () => ({ peso: 0, r: 0, g: 0, b: 0 }));
  let tr = 0, tg = 0, tb = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    tr += r; tg += gg; tb += b;
    const max = Math.max(r, gg, b), min = Math.min(r, gg, b), v = max / 255, s = max ? (max - min) / max : 0;
    if (s < 0.25 || v < 0.2) continue;
    let h = 0;
    if (max === r) h = ((gg - b) / (max - min)) % 6; else if (max === gg) h = (b - r) / (max - min) + 2; else h = (r - gg) / (max - min) + 4;
    const gr = gruppi[Math.floor(((h * 60 + 360) % 360) / 30)];
    const w = s * v;
    gr.peso += w; gr.r += r * w; gr.g += gg * w; gr.b += b * w;
  }
  const top = gruppi.reduce((a, b) => (b.peso > a.peso ? b : a));
  const n = d.length / 4;
  const [r, gg, b] = top.peso > 20 ? [top.r / top.peso, top.g / top.peso, top.b / top.peso] : [tr / n, tg / n, tb / n];
  return '#' + [r, gg, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

// ——— Attesa della pubblicazione ———

/** Chiede la pagina al sito finché la modifica non è online (o finché non passano 6 minuti). */
async function aspettaOnline(url: string, pronto: (r: Response) => boolean) {
  const fine = Date.now() + 6 * 60_000;
  await new Promise((r) => setTimeout(r, 30_000)); // Vercel impiega almeno un minuto: inutile chiedere subito
  while (Date.now() < fine) {
    try {
      const r = await fetch(`${url}?v=${Date.now()}`, { method: 'HEAD', cache: 'no-store' });
      if (pronto(r)) return true;
    } catch { /* rete assente: riprova */ }
    await new Promise((r) => setTimeout(r, 10_000));
  }
  return false;
}

const etag = async (url: string) => {
  try { return (await fetch(`${url}?v=${Date.now()}`, { method: 'HEAD', cache: 'no-store' })).headers.get('etag'); } catch { return null; }
};

// ——— Le tre aree: opere d'arte, oggettistica, abbigliamento ———

type Area = 'opere' | 'oggettistica' | 'abbigliamento';
const areaDi = (categoria: string): Area =>
  categoria === 'oggettistica' || categoria === 'abbigliamento' ? categoria : 'opere';

const AREE: Record<Area, {
  aggiungi: string; nuova: string; vuoto: string; cosa: string;
  notaFoto: string; notaRitaglio: string; titolo: string; descr: string; descrEs: string; dettagliEs: string; notaElenco: string;
}> = {
  opere: {
    aggiungi: 'Aggiungi un’opera', nuova: 'Nuova opera', vuoto: 'Nessuna opera ancora.', cosa: 'dell’opera',
    notaFoto: 'Fotografa il quadro dritto, di fronte, con buona luce. Poi lo ritagli qui sotto.',
    notaRitaglio: 'Trascina gli angoli per tenere solo il quadro, senza muro.',
    titolo: 'Es. Ragazza con l’ombrello', descr: 'Due righe sull’opera', descrEs: 'Cosa si vede, i colori, cosa la rende speciale.',
    dettagliEs: 'Es. Su tela, firmata · Grafica numerata 12/50',
    notaElenco: 'Le opere nuove compaiono per prime nella collezione. Le ultime 5 caricate vanno anche nella sala d’ingresso, in cima al sito.',
  },
  oggettistica: {
    aggiungi: 'Aggiungi un oggetto', nuova: 'Nuovo oggetto', vuoto: 'Nessun oggetto ancora: aggiungi il primo.', cosa: 'dell’oggetto',
    notaFoto: 'Fotografa l’oggetto su uno sfondo semplice, con buona luce. Poi lo ritagli qui sotto.',
    notaRitaglio: 'Trascina gli angoli per tenere solo l’oggetto.',
    titolo: 'Es. Vaso in ceramica blu', descr: 'Due righe sull’oggetto', descrEs: 'Materiale, colori, a chi regalarlo.',
    dettagliEs: 'Es. Ceramica fatta a mano · Alto 25 cm',
    notaElenco: 'Gli oggetti compaiono nella collezione del sito, nella sezione Oggettistica.',
  },
  abbigliamento: {
    aggiungi: 'Aggiungi un capo', nuova: 'Nuovo capo', vuoto: 'Nessun capo ancora: aggiungi il primo.', cosa: 'del capo',
    notaFoto: 'Fotografa il capo steso o su una gruccia, con buona luce. Poi lo ritagli qui sotto.',
    notaRitaglio: 'Trascina gli angoli per tenere solo il capo.',
    titolo: 'Es. Felpa con cappuccio rossa', descr: 'Due righe sul capo', descrEs: 'Tessuto, vestibilità, colori disponibili.',
    dettagliEs: 'Es. Taglie dalla S alla XL · 100% cotone',
    notaElenco: 'I capi compaiono nella collezione del sito, nella sezione Abbigliamento.',
  },
};

const leggiArea = (): Area => {
  try { const a = localStorage.getItem('bs-gestione-area'); if (a && a in AREE) return a as Area; } catch {}
  return 'opere';
};

// ——— La pagina ———

export function avviaGestione() {
  let opere: Opera[] = [];
  let inModifica: Opera | null = null;
  let fotoScelta = false;
  let area: Area = leggiArea();
  let areaModulo: Area = area;

  const form = $<HTMLFormElement>('[data-form-opera]');
  const errModulo = $('[data-errore]', form);
  const ritaglio = new Ritaglio($('[data-area]'), $<HTMLCanvasElement>('[data-tela]'), $('[data-box]'));
  const avviso = $('[data-avviso]');

  // Accesso
  const formAccesso = $<HTMLFormElement>('[data-form-accesso]');
  formAccesso.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $<HTMLButtonElement>('button', formAccesso);
    const err = $('[data-errore]', formAccesso);
    btn.disabled = true; err.textContent = '';
    try {
      await api('accesso', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $<HTMLInputElement>('#password').value }) });
      formAccesso.reset();
      await apriElenco();
    } catch (x) {
      err.textContent = (x as Error).message;
    } finally { btn.disabled = false; }
  });
  $('[data-esci]').addEventListener('click', async () => { await api('accesso', { method: 'DELETE' }).catch(() => {}); mostra('accesso'); });

  // Elenco
  async function apriElenco() {
    mostra('elenco');
    const ul = $('[data-elenco]');
    ul.innerHTML = '<li class="nota">Carico…</li>';
    try {
      opere = (await api<{ opere: Opera[] }>('opere')).opere;
    } catch (x) {
      ul.innerHTML = '';
      const li = document.createElement('li'); li.className = 'errore'; li.textContent = (x as Error).message; ul.append(li);
      return;
    }
    mostraElenco();
  }

  function mostraElenco() {
    const ul = $('[data-elenco]');
    const t = AREE[area];
    document.querySelectorAll<HTMLButtonElement>('[data-area]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.area === area)));
    (Object.keys(AREE) as Area[]).forEach((a) => {
      $(`[data-conta-area="${a}"]`).textContent = String(opere.filter((o) => areaDi(o.categoria) === a).length);
    });
    $('[data-nuova-testo]').textContent = t.aggiungi;
    $('[data-nota-elenco]').textContent = t.notaElenco;
    const visibili = opere.filter((o) => areaDi(o.categoria) === area);
    $('[data-conta]').textContent = `(${visibili.length})`;
    if (!visibili.length) {
      const li = document.createElement('li'); li.className = 'nota'; li.textContent = t.vuoto;
      ul.replaceChildren(li);
      return;
    }
    ul.replaceChildren(...visibili.map((o) => {
      const li = document.createElement('li');
      li.className = 'voce';
      li.innerHTML = `<span class="voce__colore"></span><div><span class="voce__titolo"></span><span class="voce__sez"></span></div>
        <div class="voce__azioni"><a class="link" target="_blank" rel="noopener">Vedi</a><button type="button" class="link" data-mod>Modifica</button><button type="button" class="link link--rosso" data-tog>Togli</button></div>`;
      $('.voce__colore', li).style.background = o.accento;
      $('.voce__titolo', li).textContent = o.titolo;
      $('.voce__sez', li).textContent = area === 'opere' ? (NOMI[o.categoria] ?? o.categoria) : '';
      $<HTMLAnchorElement>('a', li).href = `/opere/${o.slug}`;
      $<HTMLAnchorElement>('a', li).setAttribute('aria-label', `Vedi “${o.titolo}” sul sito`);
      $('[data-mod]', li).addEventListener('click', () => apriModulo(o));
      $('[data-tog]', li).addEventListener('click', () => togli(o));
      return li;
    }));
  }

  document.querySelectorAll<HTMLButtonElement>('[data-area]').forEach((b) => b.addEventListener('click', () => {
    area = b.dataset.area as Area;
    try { localStorage.setItem('bs-gestione-area', area); } catch {}
    avviso.hidden = true;
    mostraElenco();
  }));

  // Modulo
  function apriModulo(o: Opera | null) {
    inModifica = o; fotoScelta = false;
    areaModulo = o ? areaDi(o.categoria) : area;
    const t = AREE[areaModulo];
    form.reset(); errModulo.textContent = '';
    $('[data-campo-sezione]').hidden = areaModulo !== 'opere';
    $('[data-titolo-modulo]').textContent = o ? `Modifica “${o.titolo}”` : t.nuova;
    $('[data-pubblica]').textContent = o ? 'Salva le modifiche' : 'Pubblica sul sito';
    $('[data-etichetta-foto]').textContent = o ? 'Cambia la foto' : 'Scatta o scegli la foto';
    $('[data-nota-foto]').textContent = o ? 'Se non la cambi, resta la foto di adesso.' : t.notaFoto;
    $('[data-nota-ritaglio]').textContent = t.notaRitaglio;
    $('[data-legenda-descr]').textContent = t.descr;
    $<HTMLInputElement>('[name=titolo]', form).placeholder = t.titolo;
    $<HTMLTextAreaElement>('[name=descrizione]', form).placeholder = t.descrEs;
    $<HTMLInputElement>('[name=supporto]', form).placeholder = t.dettagliEs;
    $('[data-foto-vuota]').hidden = false; $('[data-ritaglio]').hidden = true;
    if (o) {
      const el = form.elements as any;
      el.titolo.value = o.titolo; el.descrizione.value = o.descrizione; el.supporto.value = o.supporto;
      const r = form.querySelector<HTMLInputElement>(`input[name=categoria][value="${o.categoria}"]`); if (r) r.checked = true;
    }
    mostra('modulo');
  }
  $('[data-nuova]').addEventListener('click', () => apriModulo(null));
  $('[data-annulla]').addEventListener('click', () => apriElenco());

  $<HTMLInputElement>('[data-foto]').addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    errModulo.textContent = '';
    try {
      await ritaglio.carica(file);
      fotoScelta = true;
      $('[data-foto-vuota]').hidden = true; $('[data-ritaglio]').hidden = false;
    } catch (x) { errModulo.textContent = (x as Error).message; }
    (e.target as HTMLInputElement).value = '';
  });
  $('[data-ruota]').addEventListener('click', () => ritaglio.ruota());
  $('[data-tutta]').addEventListener('click', () => ritaglio.tutta());

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errModulo.textContent = '';
    const dati = new FormData(form);
    dati.delete('foto');
    const t = AREE[areaModulo];
    // oggettistica e abbigliamento non hanno sezioni: la sezione è l'area stessa
    if (areaModulo !== 'opere') dati.set('categoria', areaModulo);
    if (!inModifica && !fotoScelta) { errModulo.textContent = `Aggiungi la foto ${t.cosa}.`; return; }
    if (!String(dati.get('titolo') ?? '').trim()) { errModulo.textContent = `Scrivi un titolo ${t.cosa}.`; return; }
    if (!dati.get('categoria')) { errModulo.textContent = 'Scegli la sezione dell’opera.'; return; }
    const btn = $<HTMLButtonElement>('[data-pubblica]');
    btn.disabled = true;
    try {
      if (fotoScelta) {
        const { foto, accento } = await ritaglio.esporta();
        dati.set('foto', foto, 'opera.jpg');
        dati.set('accento', accento);
      }
      const titolo = String(dati.get('titolo')).trim();
      if (inModifica) {
        const url = `/opere/${inModifica.slug}`;
        const prima = await etag(url);
        esito('salva', titolo);
        await api(`opere/${encodeURIComponent(inModifica.slug)}`, { method: 'PATCH', body: dati });
        esito('attesa', titolo, url);
        const ok = await aspettaOnline(url, (r) => r.ok && r.headers.get('etag') !== prima);
        esito(ok ? 'online' : 'lento', titolo, url);
      } else {
        esito('salva', titolo);
        const { slug } = await api<{ slug: string }>('opere', { method: 'POST', body: dati });
        const url = `/opere/${slug}`;
        esito('attesa', titolo, url);
        const ok = await aspettaOnline(url, (r) => r.ok);
        esito(ok ? 'online' : 'lento', titolo, url);
      }
    } catch (x) {
      mostra('modulo');
      errModulo.textContent = (x as Error).message;
    } finally { btn.disabled = false; }
  });

  async function togli(o: Opera) {
    if (!confirm(`Togliere “${o.titolo}” dal sito?\n\nFoto e testi verranno cancellati dal sito. Se cambi idea dovrai ricaricare la foto.`)) return;
    try {
      esito('salva', o.titolo);
      await api(`opere/${encodeURIComponent(o.slug)}`, { method: 'DELETE' });
      esito('attesa-tolta', o.titolo);
      const ok = await aspettaOnline(`/opere/${o.slug}`, (r) => r.status === 404);
      esito(ok ? 'tolta' : 'lento', o.titolo);
    } catch (x) {
      await apriElenco();
      avviso.hidden = false; avviso.textContent = (x as Error).message;
    }
  }

  // Schermata di attesa
  function esito(stato: 'salva' | 'attesa' | 'attesa-tolta' | 'online' | 'tolta' | 'lento', titolo: string, url?: string) {
    // se nel frattempo è tornato all'elenco, l'esito finale non lo riporta indietro
    const finale = stato === 'online' || stato === 'tolta' || stato === 'lento';
    if (finale && $('[data-vista="esito"]').hidden) return;
    mostra('esito');
    avviso.hidden = true;
    const giro = $('[data-giro]'), h = $('[data-esito-titolo]'), p = $('[data-esito-testo]'), a = $<HTMLAnchorElement>('[data-esito-link]');
    giro.className = 'giro';
    a.hidden = true;
    const testi = {
      salva: ['Salvataggio…', `Sto salvando “${titolo}”.`],
      attesa: ['Salvataggio riuscito', 'Il sito si sta aggiornando: di solito ci vogliono 1 o 2 minuti. Puoi aspettare qui o chiudere la pagina, va online comunque.'],
      'attesa-tolta': ['Fatto', `“${titolo}” sta sparendo dal sito: 1 o 2 minuti. Puoi anche chiudere la pagina.`],
      online: ['È online!', `“${titolo}” è sul sito.`],
      tolta: ['Fatto', `“${titolo}” non è più sul sito.`],
      lento: ['Quasi fatto', 'Il salvataggio è andato bene, ma il sito ci sta mettendo più del solito ad aggiornarsi. Ricontrolla tra qualche minuto.'],
    } as const;
    [h.textContent, p.textContent] = testi[stato];
    if (finale) giro.classList.add('fatto');
    if (url && (stato === 'online' || stato === 'lento')) { a.hidden = false; a.href = url; }
  }
  $('[data-torna]').addEventListener('click', () => apriElenco());

  // Partenza
  api<{ entrato: boolean }>('accesso')
    .then((r) => (r.entrato ? apriElenco() : mostra('accesso')))
    .catch((x) => { mostra('accesso'); $('[data-errore]', formAccesso).textContent = (x as Error).message; });
}
