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
  // On Vercel the Santa pages live at /christmas/christmas-eve, /christmas/december and so
  // on, served from their .html files in public/christmas, and the old /santa/... links
  // redirect there (vercel.json). The local preview server does the same.
  vite: {
    plugins: [{
      name: 'santa-clean-urls',
      configureServer(server) {
        const old = { book: 'christmas-eve', contact: 'contact', admin: 'admin', december: 'december', 'december-admin': 'december-admin' };
        server.middlewares.use((req, res, next) => {
          const slash = (req.url || '').match(/^\/(santa|christmas)\/([^/?]+)\/(\?.*)?$/);
          if (slash) { res.statusCode = 301; res.setHeader('Location', `/${slash[1]}/${slash[2]}${slash[3] || ''}`); return res.end(); }
          const url = req.url || '';
          const o = url.match(/^\/santa(?:\/(book|contact|admin|december|december-admin)(?:\.html)?)?\/?(\?.*)?$/);
          if (o) {
            res.statusCode = 301;
            res.setHeader('Location', (o[1] ? `/christmas/${old[o[1]]}` : '/christmas') + (o[2] || ''));
            return res.end();
          }
          if (/^\/christmas\/team\/?(\?.*)?$/.test(url)) { res.statusCode = 301; res.setHeader('Location', '/christmas/admin'); return res.end(); }
          const m = url.match(/^\/christmas\/(christmas-eve|december|contact|admin|december-admin)(\?.*)?$/);
          if (m) req.url = `/christmas/${m[1]}.html${m[2] || ''}`;
          next();
        });
      },
    }],
  },
});
