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
});
