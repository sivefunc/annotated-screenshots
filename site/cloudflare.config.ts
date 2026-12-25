/** The website, on Cloudflare: only files, with no code on the server. */
export default {
  worker: {
    name: 'annotated-screenshots',
    compatibilityDate: '2026-12-01',
    domains: ['annotated.joan.engineer'],
    assets: { notFoundHandling: '404-page' },
  },
};
