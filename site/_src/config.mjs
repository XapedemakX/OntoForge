// Single place to change when the repository moves or the site gets hosted. Run `node site/_src/build.mjs` afterwards.
export const REPO = 'https://github.com/XapedemakX/ontoforge'
export const BRANCH = 'main'
export const DOC = `${REPO}/blob/${BRANCH}/docs/guide`
export const README = { fr: `${REPO}#démarrer-docker`, en: `${REPO}/blob/${BRANCH}/README.en.md` }
// Public address of the site, without trailing slash (e.g. 'https://ontoforge.example'), decided by Jerem.
// Empty: draft mode (relative links, noindex, robots.txt Disallow: /, no sitemap).
// Set: canonical, hreflang, og:url and og:image become absolute, sitemap.xml is generated, robots.txt allows indexing.
// The environment variable SITE_URL overrides it (used by the recipe to test both modes).
export const SITE_URL = (process.env.SITE_URL ?? '').replace(/\/$/, '')
// Guide file for a language: utilisateur.md / utilisateur.en.md, with an optional anchor
export const doc = (lang, file, anchor = '') => `${DOC}/${file}${lang === 'en' ? '.en' : ''}.md${anchor ? '#' + anchor : ''}`
// GitHub heading anchor (the guide's {#id} markers are not used by GitHub, they stay in the heading text)
export const ghSlug = heading => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/ /g, '-')
