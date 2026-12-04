// PATCH: modifica testi (e, se c'è, la foto) di un'opera · DELETE: la toglie dal sito.
import type { APIRoute } from 'astro';
import { creaAlt, ErroreGestione, gestisci, json, leggiCampi, leggiFoto, percorsoImmagine, richiediAccesso, salva } from '../../../../lib/gestione';

export const prerender = false;

const trova = (elenco: { slug: string }[], slug: string) => {
  const i = elenco.findIndex((o) => o.slug === slug);
  if (i < 0) throw new ErroreGestione(404, 'Quest’opera non c’è più: forse è già stata tolta.');
  return i;
};

export const PATCH: APIRoute = (ctx) =>
  gestisci(async () => {
    richiediAccesso(ctx);
    const slug = ctx.params.slug!;
    const dati = await ctx.request.formData();
    const campi = leggiCampi(dati);
    const foto = await leggiFoto(dati, false);
    await salva((elenco) => {
      const i = trova(elenco, slug);
      const prima = elenco[i];
      const copia = [...elenco];
      copia[i] = {
        ...prima, ...campi,
        // senza una foto nuova il colore resta quello di prima
        accento: foto && campi.accento ? campi.accento : prima.accento,
        // il testo alternativo scritto a mano per le prime opere resta, a meno che cambi la descrizione
        alt: campi.descrizione === prima.descrizione && campi.titolo === prima.titolo ? prima.alt : creaAlt(campi.titolo, campi.descrizione),
      };
      return {
        elenco: copia,
        file: foto ? { [percorsoImmagine(slug)]: foto } : {},
        messaggio: `Opera modificata: ${campi.titolo}`,
      };
    });
    return json({ slug });
  });

export const DELETE: APIRoute = (ctx) =>
  gestisci(async () => {
    richiediAccesso(ctx);
    const slug = ctx.params.slug!;
    await salva((elenco) => {
      const i = trova(elenco, slug);
      return {
        elenco: elenco.filter((_, j) => j !== i),
        file: { [percorsoImmagine(slug)]: null },
        messaggio: `Opera tolta: ${elenco[i].titolo}`,
      };
    });
    return json({ tolta: slug });
  });
