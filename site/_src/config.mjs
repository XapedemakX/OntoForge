// Settings of the site. Run `node site/_src/build.mjs` after a change.
// Public address of the site, without trailing slash, given by the environment variable SITE_URL.
// Empty: draft mode (relative links, noindex, robots.txt Disallow: /, no sitemap).
// Set: canonical, hreflang, og:url and og:image become absolute and sitemap.xml is generated.
export const SITE_URL = (process.env.SITE_URL ?? '').replace(/\/$/, '')
// true while the articles are not approved: they carry a "Draft" label and the blog is only linked from the footer.
// Set to false once Jerem approves them: the label goes and the blog comes back into the main navigation.
export const BLOG_DRAFT = true
