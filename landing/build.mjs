import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { guides, hubs } from './guides.mjs';

const origin = 'https://tabstocks.app';
const socialImage = `${origin}/assets/tabstocks-social.png`;
const source = import.meta.dirname;
const output = join(source, 'dist');
const measurementId = (process.env.GA_MEASUREMENT_ID ?? '').trim();
if (measurementId && !/^G-[A-Z0-9]+$/.test(measurementId)) {
  throw new Error('GA_MEASUREMENT_ID must be a GA4 web measurement ID.');
}
const legalPages = [
  {
    slug: 'privacy',
    title: 'Privacy Policy',
    description: 'How TabStocks handles wallet, trade, notification, and diagnostic data on Android and tabstocks.app.',
  },
  {
    slug: 'terms',
    title: 'Terms of Use',
    description: 'Terms for using TabStocks, including wallet approvals, market data, onchain swaps, and the risks of tokenized stocks and ETFs.',
  },
];
const pages = new Map([...hubs, ...guides, ...legalPages].map(page => [page.slug, page]));
const pathFor = slug => slug ? `/${slug}/` : '/';
const escape = value => String(value).replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function link(slug, current, label = pages.get(slug).label ?? pages.get(slug).title) {
  return `<a href="${pathFor(slug)}"${slug === current ? ' aria-current="page"' : ''}>${escape(label)}</a>`;
}

function wordmark() {
  return '<a class="wordmark" href="/" aria-label="TabStocks home"><img src="/assets/tabstocks-logo.svg" width="649" height="128" alt=""></a>';
}

function header(current) {
  const groups = hubs.map(hub => `
    <details class="nav-group" name="site-sections">
      <summary${hub.slug === current || hub.links.includes(current) ? ' class="nav-active"' : ''}>${hub.title}</summary>
      <ul class="nav-panel">
        <li class="nav-overview">${link(hub.slug, current, `${hub.title} overview`)}</li>
        ${hub.links.map(slug => `<li>${link(slug, current)}</li>`).join('')}
      </ul>
    </details>`).join('');

  return `<header class="site-header">
    <div class="container header-inner">
      ${wordmark()}
      <button class="mobile-nav-button" type="button" aria-controls="site-nav" aria-expanded="false" hidden>Menu</button>
      <nav class="site-nav" id="site-nav" aria-label="Main navigation">
        ${groups}
        ${link('solana-seeker', current, 'The app')}
      </nav>
      <a class="header-action" href="/#markets" data-analytics-cta="header_explore_stocks">Explore stocks</a>
    </div>
  </header>`;
}

function footer(current) {
  const columns = hubs.map(hub => `
    <section>
      <h2>${link(hub.slug, current)}</h2>
      <ul>${hub.links.map(slug => `<li>${link(slug, current)}</li>`).join('')}</ul>
    </section>`).join('');

  return `<footer class="site-footer">
    <div class="container footer-inner">
      <div class="footer-brand">
        ${wordmark()}
        <p>Stocks and ETFs on Solana.</p>
        <ul>${legalPages.map(page => `<li>${link(page.slug, current)}</li>`).join('')}</ul>
        ${measurementId ? '<button class="analytics-settings" type="button" data-analytics-settings>Analytics settings</button>' : ''}
      </div>
      ${columns}
    </div>
  </footer>`;
}

function renderPage({ slug = '', title, description, body, structuredData, home = false }) {
  const canonical = origin + pathFor(slug);
  const titleTag = `${title} | TabStocks`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escape(description)}">
  <meta name="theme-color" content="#000000">
  <link rel="canonical" href="${canonical}">
  <link rel="icon" href="/assets/tabstocks-icon.svg" type="image/svg+xml">
  <link rel="icon" href="/assets/tabstocks-icon-32.png" type="image/png" sizes="32x32">
  <link rel="apple-touch-icon" href="/assets/tabstocks-icon.png" sizes="180x180">
  <meta property="og:type" content="${slug && structuredData ? 'article' : 'website'}">
  <meta property="og:site_name" content="TabStocks">
  <meta property="og:url" content="${canonical}">
  <meta property="og:title" content="${escape(titleTag)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:image" content="${socialImage}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="TabStocks wordmark and white bull on a black background">
  <meta name="twitter:card" content="summary_large_image">
  <title>${escape(titleTag)}</title>
  <link rel="stylesheet" href="/styles.css">
  <script src="/navigation.js" defer></script>
  ${measurementId ? `<script src="/analytics.js" data-measurement-id="${measurementId}" defer></script>` : ''}
  ${home ? '<script src="/market.js" defer></script>' : ''}
  ${structuredData ? `<script type="application/ld+json">${JSON.stringify(structuredData).replaceAll('<', '\\u003c')}</script>` : ''}
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>
  ${header(slug)}
  <main id="main" tabindex="-1">${body}</main>
  ${footer(slug)}
  ${measurementId ? `<section class="analytics-banner" aria-label="Analytics preferences" hidden>
    <div><h2>Help improve TabStocks</h2><p>Allow optional usage analytics to help us understand what you use.</p></div>
    <div class="analytics-actions"><button type="button" data-analytics-choice="denied">No thanks</button><button type="button" data-analytics-choice="granted">Allow analytics</button></div>
  </section>` : ''}
</body>
</html>
`;
}

function listing(slugs) {
  return `<ul class="guide-list">${slugs.map(slug => {
    const guide = pages.get(slug);
    return `<li><a href="${pathFor(slug)}"><span>${escape(guide.label)}</span><p>${escape(guide.description)}</p></a></li>`;
  }).join('')}</ul>`;
}

function hubBody(hub) {
  return `<div class="container library-page">
    <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a><span aria-current="page">${hub.title}</span></nav>
    <div class="page-intro">
      <h1>${escape(hub.heading)}</h1>
      <p>${escape(hub.description)}</p>
    </div>
    ${listing(hub.links)}
  </div>`;
}

function articleBody(guide, hub) {
  const sections = guide.sections.map(([heading, paragraph]) => ({
    heading, paragraph, id: heading.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''),
  }));
  return `<div class="container library-page">
    <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a>${link(hub.slug, guide.slug)}<span aria-current="page">${escape(guide.label)}</span></nav>
    <article>
      <header class="page-intro">
        <h1>${escape(guide.title)}</h1>
        <p>${escape(guide.description)}</p>
      </header>
      <div class="reading-grid">
        <nav class="article-toc" aria-label="On this page">
          <p>On this page</p>
          <ul>${sections.map(({ heading, id }) => `<li><a href="#${id}">${escape(heading)}</a></li>`).join('')}</ul>
        </nav>
        <div class="article-copy">
          ${sections.map(({ heading, paragraph, id }) => `<section><h2 id="${id}">${escape(heading)}</h2><p>${escape(paragraph)}</p></section>`).join('')}
          <section class="source-list">
            <h2>Sources</h2>
            <ul>${guide.sources.map(([label, url]) => `<li><a href="${escape(url)}">${escape(label)}</a></li>`).join('')}</ul>
          </section>
        </div>
      </div>
    </article>
    <section class="related-guides" aria-labelledby="related-title">
      <h2 id="related-title">Keep reading</h2>
      ${listing(guide.related)}
    </section>
  </div>`;
}

function articleMetadata(guide, hub) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Article', headline: guide.title, description: guide.description,
        mainEntityOfPage: origin + pathFor(guide.slug), inLanguage: 'en',
        author: { '@type': 'Organization', name: 'TabStocks', url: origin },
        citation: guide.sources.map(([, url]) => url) },
      { '@type': 'BreadcrumbList', itemListElement: [
        ['Home', ''], [hub.title, hub.slug], [guide.label, guide.slug],
      ].map(([name, slug], index) => ({
        '@type': 'ListItem', name, position: index + 1, item: origin + pathFor(slug),
      })) },
    ],
  };
}

async function writePage(page) {
  const directory = join(output, page.slug ?? '');
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'index.html'), renderPage(page));
}

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await Promise.all(['assets', '.well-known', 'styles.css', 'market.js', 'navigation.js', ...(measurementId ? ['analytics.js'] : [])].map(file =>
  cp(join(source, file), join(output, file), { recursive: true })));

const home = await readFile(join(source, 'home.html'), 'utf8');
await writePage({
  title: 'Trade stocks on Solana',
  description: 'Track tokenized U.S. stocks and ETFs in TabStocks on iPhone. Trade onchain with Seeker Wallet on Solana Mobile Seeker.',
  body: home + `<section class="guide-band" aria-labelledby="guide-band-title">
    <div class="container">
      <h2 id="guide-band-title">Explore the onchain stock market</h2>
      ${listing(['stocks-on-solana', 'read-onchain-stock-prices', 'sunrise'])}
      <a class="text-link" href="/learn/" data-analytics-cta="browse_guides">Browse all guides</a>
    </div>
  </section>`,
  home: true,
});

for (const hub of hubs) {
  await writePage({ ...hub, title: hub.heading, body: hubBody(hub) });
  for (const slug of hub.links) {
    const guide = pages.get(slug);
    await writePage({ ...guide, body: articleBody(guide, hub), structuredData: articleMetadata(guide, hub) });
  }
}

for (const page of legalPages) {
  await writePage({ ...page, body: await readFile(join(source, `${page.slug}.html`), 'utf8') });
}

const urls = ['', ...pages.keys()].map(slug => `  <url><loc>${origin + pathFor(slug)}</loc></url>`).join('\n');
await Promise.all([
  writeFile(join(output, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`),
  writeFile(join(output, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`),
]);

console.log(`Built ${pages.size + 1} TabStocks pages.`);
