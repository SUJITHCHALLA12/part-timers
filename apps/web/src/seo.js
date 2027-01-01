export const slugify = (v) => String(v).toLowerCase().trim()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const titleCase = (slug) => slug.split('-').filter(Boolean)
  .map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

export const SITE_ORIGIN = 'https://part-timers.vercel.app';

export const HOME_SEO = {
  title: 'Part-Timers — part-time jobs near you',
  description: 'Find part-time work near you or hire local help. Browse open jobs with clear pay, area and timings. No sign-in needed to browse, no fees charged to workers.',
  path: '/',
};

/** Static routes prerendered at build time; single source for setSeo + prerender. */
export const STATIC_SEO = {
  safety: { title: 'Safety on Part-Timers — Part-Timers', description: 'Safety on Part-Timers for Part-Timers, local part-time work in India.', path: '/safety' },
  terms: { title: 'Terms of use — Part-Timers', description: 'Terms of use for Part-Timers, local part-time work in India.', path: '/terms' },
  privacy: { title: 'Privacy — Part-Timers', description: 'Privacy for Part-Timers, local part-time work in India.', path: '/privacy' },
  help: { title: 'Help — Part-Timers', description: 'Help for Part-Timers, local part-time work in India.', path: '/help' },
};

function setTag(selector, create, attrs) {
  let el = document.head.querySelector(selector);
  if (!el) { el = create(); document.head.appendChild(el); }
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

/** Per-route title/meta/OG/canonical/JSON-LD for indexable pages. */
export function setSeo({ title, description, path, jsonLd }) {
  const url = `${window.location.origin}${path}`;
  document.title = title;
  setTag('meta[name="description"]', () => document.createElement('meta'),
    { name: 'description', content: description });
  setTag('link[rel="canonical"]', () => document.createElement('link'),
    { rel: 'canonical', href: url });
  for (const [prop, content] of [['og:title', title], ['og:description', description],
    ['og:url', url], ['og:type', 'website'], ['og:image', `${window.location.origin}/og-image.png`]]) {
    setTag(`meta[property="${prop}"]`, () => document.createElement('meta'), { property: prop, content });
  }
  document.head.querySelectorAll('script[data-seo-jsonld]').forEach((n) => n.remove());
  if (jsonLd) {
    const s = document.createElement('script');
    s.type = 'application/ld+json'; s.dataset.seoJsonld = '1';
    s.textContent = JSON.stringify(jsonLd);
    document.head.appendChild(s);
  }
}

export const jobJsonLd = (job) => ({
  '@context': 'https://schema.org', '@type': 'JobPosting',
  title: job.title, description: job.description || job.title,
  datePosted: job.created_at,
  ...(job.ends_at ? { validThrough: job.ends_at } : {}),
  employmentType: 'PART_TIME',
  hiringOrganization: { '@type': 'Organization', name: job.employer_name || 'Local employer on Part-Timers' },
  jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: job.area, addressCountry: 'IN' } },
  baseSalary: { '@type': 'MonetaryAmount', currency: 'INR',
    value: { '@type': 'QuantitativeValue', value: job.pay_amount_paise / 100,
      unitText: { hour: 'HOUR', day: 'DAY', shift: 'DAY', month: 'MONTH' }[job.pay_period] || 'DAY' } },
});
