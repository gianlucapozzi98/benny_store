// @ts-check
import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';

// Indirizzo pubblico attuale (Vercel). Con un dominio proprio: SITE_URL=https://... npm run build
const SITE = process.env.SITE_URL ?? 'https://bennystore.vercel.app';

export default defineConfig({
  site: SITE,
  // Il sito resta statico; solo le API di /gestione (prerender = false) girano come funzioni Vercel.
  adapter: vercel(),
  trailingSlash: 'never',
  build: { format: 'file', inlineStylesheets: 'always' },
  image: { responsiveStyles: false },
  devToolbar: { enabled: false },
});
