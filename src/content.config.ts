import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

// Frontmatter only: these files feed the menu (src/lib/nav.ts). Every page
// has its own .astro file in src/pages/.
const pages = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/pages' }),
  schema: z.object({
    title: z.string(),
    slug: z.string(),
    navOrder: z.number().optional(),
  }),
});

export const collections = { pages };
