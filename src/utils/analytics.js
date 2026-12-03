/**
 * Google Analytics through the Google tag container (3 Dec 2026). VITE_GTM_ID (.env.production
 * only) names the container; it sends to the GA4 property with Google's automatic page views
 * (including this app's route changes), scrolls, outbound clicks, file downloads and site search.
 *
 * It loads only on the real site: never in development, never on the dev website (no id there),
 * never in the pre-render's browser (navigator.webdriver, and its localhost address), and never
 * when the page is opened from any address but the site's own.
 *
 * On top of that, the things that matter are sent as named events (trackApiSuccess, called by
 * services/api.js after a form's request succeeds): enquiries, sign-ups, registrations, orders,
 * affiliate applications; plus WhatsApp and phone clicks (installClickTracking). Nothing personal
 * is ever sent: no names, emails, phone numbers or free text. Only what happened and for which
 * programme. Mark generate_lead, sign_up, event_registration, competition_registration and
 * order_placed as key events in GA4 (Admin → Events).
 */
import { SITE_URL } from '../config/env.js';

const GTM_ID = (import.meta.env.VITE_GTM_ID || '').trim();

let enabled = false;

function shouldLoad() {
  if (typeof window === 'undefined' || !GTM_ID || import.meta.env.DEV) return false;
  if (navigator.webdriver) return false;
  try {
    const bare = (h) => h.replace(/^www\./, '');
    return bare(window.location.hostname) === bare(new URL(SITE_URL).hostname);
  } catch {
    return false;
  }
}

export function installAnalytics() {
  if (enabled || !shouldLoad()) return;
  enabled = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(GTM_ID)}`;
  document.head.appendChild(script);
  installClickTracking();
}

export function track(name, params = {}) {
  if (!enabled || typeof window.gtag !== 'function') return;
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  try {
    window.gtag('event', name, clean);
  } catch {
    /* analytics must never break the site */
  }
}

const money = (amount, currency) => (Number(amount) > 0 ? { value: Number(amount), currency: currency || 'KES' } : {});

// Which successful POST means what. `path` is the request's address; `body` what was sent
// (only its programme-level fields are read); `data` the API's answer.
const RULES = [
  { test: /^\/api\/public\/leads$/, event: (body) => ['generate_lead', { form: 'enquiry', programme: body?.interestedIn || body?.programme }] },
  { test: /^\/api\/public\/contact$/, event: () => ['generate_lead', { form: 'contact' }] },
  { test: /^\/api\/public\/diagnostics\/([^/]+)\/submit$/, event: (body, data, m) => ['diagnostic_complete', { pathway: decodeURIComponent(m[1]) }] },
  { test: /^\/api\/public\/bootcamp-enrollments\/educator$/, event: (body, data) => ['sign_up', { method: 'website', programme: 'tot_bootcamp', ...money(data?.amountDue ?? data?.data?.amountDue, data?.currency ?? data?.data?.currency) }] },
  { test: /^\/api\/public\/bootcamp-enrollments$/, event: (body, data) => ['sign_up', { method: 'website', programme: 'bootcamp', children: Array.isArray(body?.children) ? body.children.length : 1, ...money(data?.amountDue ?? data?.data?.amountDue, data?.currency ?? data?.data?.currency) }] },
  { test: /^\/api\/public\/pathway-enrollments$/, event: (body, data) => ['sign_up', { method: 'website', programme: 'pathway', billing_period: body?.billingPeriod, ...money(data?.amountDue ?? data?.data?.amountDue, data?.currency ?? data?.data?.currency) }] },
  { test: /^\/api\/public\/home-learning\/signups$/, event: (body, data) => ['sign_up', { method: 'website', programme: 'home_learning', billing_period: data?.billingPeriod, children: data?.childCount, ...money(data?.amountDue, data?.currency) }] },
  { test: /^\/api\/public\/clubs\/signups$/, event: (body, data) => ['sign_up', { method: 'website', programme: 'tech_club', billing_period: data?.billingPeriod, children: data?.childCount, ...money(data?.amountDue, data?.currency) }] },
  { test: /^\/api\/public\/events\/([^/]+)\/registrations$/, event: (body, data, m) => ['event_registration', { event_slug: decodeURIComponent(m[1]), party_size: body?.partySize, waiting_list: (data?.registration?.status || data?.status) === 'waitlisted' ? 'yes' : undefined }] },
  { test: /^\/api\/public\/competitions\/([^/]+)\/registrations$/, event: (body, data, m) => ['competition_registration', { competition_slug: decodeURIComponent(m[1]), entry: body?.entryType, ...money(data?.amountDue, data?.currency) }] },
  { test: /^\/api\/public\/orders$/, event: (body, data) => ['order_placed', { transaction_id: data?.orderNumber, items: Array.isArray(data?.items) ? data.items.length : undefined, ...money(data?.total, data?.currency) }] },
  { test: /^\/api\/public\/affiliate-applications$/, event: () => ['affiliate_application', {}] },
];

// Called by services/api.js after a POST succeeds.
export function trackApiSuccess(config, data) {
  if (!enabled || !config || String(config.method).toLowerCase() !== 'post') return;
  const path = String(config.url || '').replace(/^https?:\/\/[^/]+/, '').split('?')[0];
  let body = config.data;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  for (const rule of RULES) {
    const m = path.match(rule.test);
    if (!m) continue;
    const [name, params] = rule.event(body || {}, data || {}, m);
    track(name, params);
    return;
  }
}

// WhatsApp and phone buttons anywhere on the site.
function installClickTracking() {
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[href]');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    const where = window.location.pathname;
    if (/^tel:/i.test(href)) track('phone_click', { page: where });
    else if (/wa\.me|api\.whatsapp\.com|whatsapp:/i.test(href)) track('whatsapp_click', { page: where });
  }, { capture: true });
}
