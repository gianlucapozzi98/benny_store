// Accesso alla pagina /gestione. GET: sono dentro? · POST: entra con la password · DELETE: esci.
import type { APIRoute } from 'astro';
import { accedi, entrato, esci, gestisci, json } from '../../../lib/gestione';

export const prerender = false;

export const GET: APIRoute = (ctx) => gestisci(async () => json({ entrato: entrato(ctx) }));

export const POST: APIRoute = (ctx) =>
  gestisci(async () => {
    const { password } = await ctx.request.json().catch(() => ({ password: '' }));
    await accedi(ctx, String(password ?? ''));
    return json({ entrato: true });
  });

export const DELETE: APIRoute = (ctx) =>
  gestisci(async () => {
    esci(ctx);
    return json({ entrato: false });
  });
