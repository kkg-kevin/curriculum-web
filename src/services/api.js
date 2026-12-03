/**
 * Single axios instance for the public API. Mirrors client/src/services/api.js's
 * pattern (one instance, base URL from env) but carries NO auth — this site never
 * receives a JWT (spec §2, §8).
 *
 * While VITE_USE_MOCK=true, requests are served from src/mocks/ instead of the
 * network, via a custom axios adapter.
 */
import axios from 'axios';
import { API_URL, USE_MOCK } from '../config/env.js';
import { mockAdapter } from '../mocks/mockApi.js';
import { visitSourceHeader } from '../utils/visitSource.js';
import { trackApiSuccess } from '../utils/analytics.js';

const api = axios.create({
  baseURL: API_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

if (USE_MOCK) {
  api.defaults.adapter = mockAdapter;
  console.info(
    '[api] OFFLINE MODE (VITE_USE_MOCK=true) — data from src/mocks/ fixtures, ' +
      'form submissions not stored. Point VITE_API_URL at the curriculum system\'s ' +
      'backend and set VITE_USE_MOCK=false to use live data. See SYSTEM_INTEGRATION.md.',
  );
}

/**
 * Every form this site posts (enquiry, contact, diagnostic, bootcamp enrolment, home-schooling
 * sign-up) carries how the visitor first found the site — utils/visitSource.js. The API stores it
 * on the lead it creates; reads never carry it.
 */
api.interceptors.request.use((config) => {
  if (config.method === 'post') {
    const visit = visitSourceHeader();
    if (visit) config.headers['X-Visit-Source'] = visit;
  }
  return config;
});

// A form that went through is sent to Google Analytics as a named event (utils/analytics.js;
// only on the live site, never anything personal).
api.interceptors.response.use((res) => {
  try {
    trackApiSuccess(res.config, res.data?.data ?? res.data);
  } catch {
    /* analytics must never break a form */
  }
  return res;
});

/**
 * Normalise errors so UI code has one shape to handle.
 */
api.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error.response?.status ?? 0;
    const message =
      error.response?.data?.message ||
      error.message ||
      'Something went wrong. Please try again.';
    return Promise.reject({ status, message, raw: error });
  },
);

export default api;

// ---- Public API surface (spec §4) --------------------------------------------

export const publicApi = {
  // "What parents say" — comments parents agreed to share about the educators teaching their
  // children, featured by the team in the portal (server: modules/mentor-reviews/). No names.
  listTestimonials: () => api.get('/api/public/testimonials').then((r) => (Array.isArray(r.data?.data) ? r.data.data : [])),

  listPathways: () => api.get('/api/public/pathways').then((r) => r.data),
  getPathway: (slug) => api.get(`/api/public/pathways/${encodeURIComponent(slug)}`).then((r) => r.data),

  // Projects = the designated admin's `type: "project"` assessments marked "For sale" in the
  // Assessment Builder (WEBSITE_INTEGRATION_CONTRACT.md §3.3/§3.4). Not the old bootcamp/project
  // catalog (removed 4 Sep 2026) — a different, deliberate feature.
  listProjects: () => api.get('/api/public/projects').then((r) => r.data),
  getProject: (slug) => api.get(`/api/public/projects/${encodeURIComponent(slug)}`).then((r) => r.data),

  // Store = the designated admin's shared `inventory` items flipped "For sale" in the portal's
  // Inventory panel (WEBSITE_INTEGRATION_CONTRACT.md §3.5/§3.6). Physical goods — the Quarky
  // robot, kits, accessories.
  listStoreItems: () => api.get('/api/public/store').then((r) => r.data),
  getStoreItem: (slug) => api.get(`/api/public/store/${encodeURIComponent(slug)}`).then((r) => r.data),

  // Home Schooling packages = the designated admin's Home Learning packages ticked "Show on the
  // website" in the portal's Home Learning → Packages (WEBSITE_INTEGRATION_CONTRACT.md, Home
  // Learning handoff). The same records families are signed up and invoiced on.
  listHomeLearningPackages: () => api.get('/api/public/home-learning/packages').then((r) => r.data),
  getHomeLearningPackage: (idOrSlug) =>
    api.get(`/api/public/home-learning/packages/${encodeURIComponent(idOrSlug)}`).then((r) => r.data),

  // Bootcamps = the designated admin's Event curricula (short-run cohorts) flipped "List on
  // the website" in the portal's Event view (WEBSITE_INTEGRATION_CONTRACT.md §3.1/§3.2).
  // Reintroduced 10 Sep 2026 as a for-sale flag on the existing Event concept — not the old
  // `public_bootcamps` marketing table removed 4 Sep 2026.
  listBootcamps: () => api.get('/api/public/bootcamps').then((r) => r.data),
  getBootcamp: (slug) => api.get(`/api/public/bootcamps/${encodeURIComponent(slug)}`).then((r) => r.data),

  // Competitions = the designated admin's `competitions` records flipped "Show on the website"
  // in the portal's Competitions module, status Open/Closed (WEBSITE_INTEGRATION_CONTRACT.md
  // §3.13). Each has tracks[] — the Codeavour-style track cards. Added 10 Sep 2026.
  // General events — showcases, open days, talks (server: modules/general-events/). Free; people
  // register with name, phone and email, then optionally "about you". A registration's own page is
  // reached by the private token in its link (never by email address).
  listEvents: ({ past = false } = {}) => api.get('/api/public/events', { params: past ? { past: 1 } : {} }).then((r) => (Array.isArray(r.data?.data) ? r.data.data : [])),
  getEvent: (slug) => api.get(`/api/public/events/${encodeURIComponent(slug)}`).then((r) => r.data.data),
  getEventPopup: () => api.get('/api/public/events-popup').then((r) => r.data?.data || null),
  registerForEvent: (slug, payload) => api.post(`/api/public/events/${encodeURIComponent(slug)}/registrations`, payload).then((r) => r.data.data),
  getEventRegistration: (token) => api.get(`/api/public/event-registrations/${encodeURIComponent(token)}`).then((r) => r.data.data),
  saveEventDetails: (token, payload) => api.put(`/api/public/event-registrations/${encodeURIComponent(token)}/details`, payload).then((r) => r.data.data),
  cancelEventRegistration: (token) => api.post(`/api/public/event-registrations/${encodeURIComponent(token)}/cancel`).then((r) => r.data.data),

  listCompetitions: () => api.get('/api/public/competitions').then((r) => r.data),
  getCompetition: (idOrSlug) => api.get(`/api/public/competitions/${encodeURIComponent(idOrSlug)}`).then((r) => r.data),
  // Registering for a track (20 Nov 2026): one participant or a whole team → { registrationNumber,
  // status, amountDue, currency, invoiceNumber, pay } (pay = the Payment step's data; null when free).
  registerForCompetition: (idOrSlug, payload) =>
    api.post(`/api/public/competitions/${encodeURIComponent(idOrSlug)}/registrations`, payload).then((r) => r.data.data),

  // Locations (25 Nov 2026) = those hubs grouped by town, each town with the bootcamps and
  // pathways running there — the /locations pages (server: public-location.service.js).
  listLocations: () => api.get('/api/public/locations').then((r) => r.data),
  getLocation: (slug) => api.get(`/api/public/locations/${encodeURIComponent(slug)}`).then((r) => r.data),

  // Hubs = the designated admin's ACTIVE, NON-SCHOOL learning hubs with their operational
  // schedule — for the enrolment flow's "Type" picker. `/types` lists the choosable hub types.
  listHubTypes: () => api.get('/api/public/hubs/types').then((r) => r.data),
  listHubs: (type) =>
    api
      .get('/api/public/hubs', { params: type ? { type } : {} })
      .then((r) => r.data),

  // One hub's full profile — the "Running at" list's own detail page (BootcampDetailPage links
  // out here by hub id). Separate from listHubs/listHubTypes above, which serve the enrolment
  // flow's Type picker with a narrower, schedule-only projection.
  getHub: (id) => api.get(`/api/public/hubs/${encodeURIComponent(id)}`).then((r) => r.data),

  /** Enroll + Contact share this endpoint, differentiated by `interestedIn` (spec §4.5). */
  submitLead: (payload) => api.post('/api/public/leads', payload).then((r) => r.data),

  /** Optional simpler general-inquiry variant (spec §4.5). */
  submitContact: (payload) => api.post('/api/public/contact', payload).then((r) => r.data),

  // ---- Public diagnostics (WEBSITE_INTEGRATION_CONTRACT.md §3.8, §4.3) ----------

  /** GET /api/public/diagnostics/:pathwayIdOrSlug/availability — never errors. */
  getDiagnosticAvailability: (pathwayIdOrSlug) =>
    api
      .get(`/api/public/diagnostics/${encodeURIComponent(pathwayIdOrSlug)}/availability`)
      .then((r) => r.data),

  /** GET /api/public/diagnostics/:pathwayIdOrSlug?age= — question set for that age. */
  getDiagnostic: (pathwayIdOrSlug, age) =>
    api
      .get(`/api/public/diagnostics/${encodeURIComponent(pathwayIdOrSlug)}`, { params: { age } })
      .then((r) => r.data),

  /**
   * GET /api/public/diagnostics/attempts/:attemptId — the permanent, shareable graded report.
   * `attemptId` is the opaque uuid the submit response returned. 404 for an unknown id.
   */
  getDiagnosticReport: (attemptId) =>
    api
      .get(`/api/public/diagnostics/attempts/${encodeURIComponent(attemptId)}`)
      .then((r) => r.data),

  /**
   * POST /api/public/diagnostics/:pathwayIdOrSlug/submit — grades synchronously and returns the
   * report (+ a permanent `attemptId`). Body is just `{ answers, childName?, childAge }` — no
   * contact info; no lead is created here.
   */
  submitDiagnostic: (pathwayIdOrSlug, payload) =>
    api
      .post(`/api/public/diagnostics/${encodeURIComponent(pathwayIdOrSlug)}/submit`, payload)
      .then((r) => r.data),

  // ---- Bootcamp enrollment (auto-provisioned account) ---------------------------
  // Unlike submitLead above, this doesn't just notify staff — it immediately creates a real
  // learner login in the curriculum system (a fresh name@digifunzi.com address + a one-time
  // temporary password returned in this same response), enrolled into the bootcamp's own hub
  // and class. The account can log in right away but stays read-only until an admin records a
  // cash payment against it (see server: bootcamp-enrollment.service.js).
  submitBootcampEnrollment: (payload) =>
    api.post('/api/public/bootcamp-enrollments', payload).then((r) => r.data),
  // A TOT (training of trainers) bootcamp: the educator enrols themself — their account, their
  // place, one invoice to pay (server: bootcamp-enrollment/educator-enrollment.service.js).
  submitEducatorEnrollment: (payload) =>
    api.post('/api/public/bootcamp-enrollments/educator', payload).then((r) => r.data),
  // A priced pathway's enrolment: logins, the chosen hub, one invoice to pay (server:
  // pathway-enrollment/).
  submitPathwayEnrollment: (payload) =>
    api.post('/api/public/pathway-enrollments', payload).then((r) => r.data),
  // A referral code typed at sign-up: { valid } only — never whose it is (server: modules/affiliates/).
  checkReferralCode: (code) =>
    api.get(`/api/public/referral-codes/${encodeURIComponent(code)}`).then((r) => r.data.data),
  // Becoming an affiliate (server: modules/affiliates/): the programme's offer, and applying. An
  // affiliate follows their referrals by signing in to their Digifunzi account (APP_URL).
  // `team` = a manager's recruit link code (?team=CODE): the answer then names whose team it is.
  getAffiliateProgramme: (team) => api.get('/api/public/affiliate-programme', { params: team ? { team } : {} }).then((r) => r.data.data),
  applyAffiliate: (payload) => api.post('/api/public/affiliate-applications', payload).then((r) => r.data.data),
  // "Already have a Digifunzi account? Sign in" on a sign-up: a short-lived parent token and the
  // parent's details — never a portal session (server: auth/parent-signup.js).
  parentSignIn: (payload) =>
    api.post('/api/public/parent-sign-in', payload).then((r) => r.data),

  // ---- Home Schooling sign-up (creates the family's accounts) ----------------------
  // Creates the household, the parent's login (email + password) and each child's login
  // (username + password), plus the first billing period's invoice. The logins show "payment pending"
  // until an admin approves the (cash) payment (see server: home-learning-signup.service.js).
  // Resolves to { householdId, packageName, childCount, amount, billingPeriod, currency, invoiceNumber,
  // amountDue, parentEmail, children: [{ name, username }] }.
  submitHomeLearningSignup: (payload) =>
    api.post('/api/public/home-learning/signups', payload).then((r) => r.data.data),

  // ---- Estate Tech Clubs: packages + sign-up ----------------------------------------
  // Club packages = the designated admin's Tech Club packages ticked "Show on the website" in the
  // portal's Billing → Packages. Each lists the clubs it's offered at: hubIds (ids from listHubs)
  // or allClubs: true. Same shape as the Home Schooling packages otherwise.
  listClubPackages: () => api.get('/api/public/clubs/packages').then((r) => r.data),
  // Same as the Home Schooling sign-up, for a club (no home address): creates the membership, the
  // parent's login, each child's login and the first month's invoice, locked until an admin
  // approves the (cash) payment (see server: tech-clubs/club-signup.service.js). Resolves to
  // { membershipId, clubName, packageName, childCount, amount, billingPeriod, currency, invoiceNumber,
  //   amountDue, parentEmail, children: [{ name, username }] }.
  submitClubSignup: (payload) =>
    api.post('/api/public/clubs/signups', payload).then((r) => r.data.data),

  // ---- Pay now by M-Pesa, after a sign-up (no login) ---------------------------------
  // Each sign-up above answers with `pay: { token, methods, paybill?, account?, accountLabel? }`
  // (null when nothing is due): `methods` are the ways to pay it (PaymentStep.jsx), and the
  // Paybill fields are only there while the M-Pesa phone prompt is set up. The token opens that one
  // invoice (server: payments/payment-links.js).
  //   getPayment  → { invoiceNumber, status, currency, total, amountDue, paid, mpesa: { enabled, paybill, account }, methods, notices,
  //                   plans, chosenPlan, schedule, next } — `plans` are the part-payment plans the family
  //                   may still choose (before anything is paid); `next` is the next part to pay.
  //   choosePaymentPlan → the same, after choosing a plan (`planKey`) or the whole amount at once (null).
  //   payByMpesa  → the prompt: { id, status: "pending", message, amount, phone }
  //   getPaymentRequest → the same prompt later: status pending | successful | failed | cancelled | timeout | error
  // ---- Buying: the cart's checkout (server: modules/orders) ------------------------------
  //   getCheckout → { pickup: { enabled, note, hubs: [{ id, name, town }] }, delivery: { enabled, fee, note } }
  //   placeOrder  → { orderNumber, invoiceNumber, currency, subtotal, deliveryFee, total, amountDue,
  //                   fulfilment, items, parentAccount, child, pay } — `pay` feeds PaymentStep.
  getCheckout: () => api.get('/api/public/checkout').then((r) => r.data.data),
  placeOrder: (payload) => api.post('/api/public/orders', payload).then((r) => r.data.data),
  getPayment: (token) => api.get(`/api/public/payments/${encodeURIComponent(token)}`).then((r) => r.data.data),
  choosePaymentPlan: (token, planKey) =>
    api.post(`/api/public/payments/${encodeURIComponent(token)}/plan`, { planKey }).then((r) => r.data.data),
  payByMpesa: (token, payload) =>
    api.post(`/api/public/payments/${encodeURIComponent(token)}/mpesa`, payload).then((r) => r.data.data),
  getPaymentRequest: (token, requestId) =>
    api
      .get(`/api/public/payments/${encodeURIComponent(token)}/mpesa/${encodeURIComponent(requestId)}`)
      .then((r) => r.data.data),
  // "I've paid" on the Payment step: { method: paybill | send_money | bank_transfer | cheque | cash,
  // reference (M-Pesa code / bank reference / cheque number), amount?, phone? } → the notice
  // { id, method, methodLabel, reference, amount, status: "pending" } for staff to confirm
  // (server: payments/payment-notices.service.js).
  submitPaymentNotice: (token, payload) =>
    api.post(`/api/public/payments/${encodeURIComponent(token)}/notices`, payload).then((r) => r.data.data),
};
