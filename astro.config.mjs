// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  // Old addresses that were shared before pages moved or merged keep working.
  redirects: {
    '/event-booking/christmas-proposal': '/christmas#band',
    '/christmas-proposal': '/christmas#band',
    '/event-booking': '/contact-us',
    '/donate': '/contact-us',
    '/thank-you': '/',
    '/about-us/our-team': '/about-us#team',
    '/about-us/our-church': '/about-us#church',
    '/about-us/our-band': '/our-band',
    '/join': '/join-us#register',
  },
  // On Vercel, /santa/book, /santa/contact and /santa/admin are served from
  // their .html files (vercel.json). The local preview server does the same,
  // so those links work before deploying too.
  vite: {
    plugins: [{
      name: 'santa-clean-urls',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          const m = req.url && req.url.match(/^\/santa\/(book|contact|admin)(\?.*)?$/);
          if (m) req.url = `/santa/${m[1]}.html${m[2] || ''}`;
          next();
        });
      },
    }],
  },
});
