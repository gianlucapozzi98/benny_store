// @ts-check
import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';

// Indirizzo pubblico del sito (dominio su Vercel; bennystore.it reindirizza a www). Si può cambiare con SITE_URL=https://...
const SITE = process.env.SITE_URL ?? 'https://www.bennystore.it';

export default defineConfig({
  site: SITE,
  // Il sito resta statico; solo le API di /gestione (prerender = false) girano come funzioni Vercel.
  adapter: vercel(),
  trailingSlash: 'never',
  build: { format: 'file', inlineStylesheets: 'always' },
  image: { responsiveStyles: false },
  devToolbar: { enabled: false },
});
