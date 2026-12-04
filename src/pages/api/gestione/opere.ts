// GET: l'elenco delle opere com'è ora · POST: aggiunge un'opera (foto + testi), in cima alla collezione.
import type { APIRoute } from 'astro';
import { creaAlt, creaSlug, gestisci, json, leggiCampi, leggiElenco, leggiFoto, percorsoImmagine, richiediAccesso, salva } from '../../../lib/gestione';

export const prerender = false;

export const GET: APIRoute = (ctx) =>
  gestisci(async () => {
    richiediAccesso(ctx);
    return json({ opere: await leggiElenco() });
  });

export const POST: APIRoute = (ctx) =>
  gestisci(async () => {
    richiediAccesso(ctx);
    const dati = await ctx.request.formData();
    const campi = leggiCampi(dati);
    const foto = (await leggiFoto(dati, true))!;
    let slug = '';
    await salva((elenco) => {
      slug = creaSlug(campi.titolo, elenco);
      const nuova = {
        slug, ...campi, accento: campi.accento || '#8a6f4d', alt: creaAlt(campi.titolo, campi.descrizione),
        aggiunta: new Date().toISOString(), // serve alla sala d'ingresso: le ultime arrivate vanno in vetrina
      };
      return {
        elenco: [nuova, ...elenco],
        file: { [percorsoImmagine(slug)]: foto },
        messaggio: `Nuova opera: ${campi.titolo}`,
      };
    });
    return json({ slug }, 201);
  });
