import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Pool, PoolClient } from 'pg';
import { env } from '../config/env.js';
import { pool, withAuthBypassContext } from './pool.js';

export const DEFAULT_HEADER_NAV = [
  {
    id: 'nav-products',
    label: 'Product',
    url: '/products',
    openInNewTab: false,
    isEnabled: true,
    sortOrder: 1,
    children: [
      { id: 'sub-pos', label: 'POS & Billing Terminal', description: 'Fast dine-in, takeaway & delivery billing', url: '/products#pos' },
      { id: 'sub-kds', label: 'Kitchen Display & KOT', description: 'Station routing & business-day reset controls', url: '/features#kot' },
      { id: 'sub-features', label: 'All Capabilities', description: 'GST billing, CRM, tables, staff & reports', url: '/features' },
      { id: 'sub-solutions', label: 'Outlet Solutions', description: 'Restaurants, cafes, bakeries & cloud kitchens', url: '/solutions' }
    ]
  },
  { id: 'nav-pricing', label: 'Pricing', url: '/pricing', openInNewTab: false, isEnabled: true, sortOrder: 2, children: [] },
  {
    id: 'nav-resources',
    label: 'Resources',
    url: '/documentation',
    openInNewTab: false,
    isEnabled: true,
    sortOrder: 3,
    children: [
      { id: 'sub-docs', label: 'Documentation', description: 'Setup guides, thermal printing & tax slabs', url: '/documentation' },
      { id: 'sub-help', label: 'Help Center', description: 'Answers for daily counter & kitchen operations', url: '/help-center' },
      { id: 'sub-blog', label: 'Blog & Guides', description: 'Hospitality playbooks & product updates', url: '/blog' },
      { id: 'sub-faq', label: 'FAQ', description: 'Common questions answered clearly', url: '/faq' }
    ]
  },
  { id: 'nav-about', label: 'About', url: '/about', openInNewTab: false, isEnabled: true, sortOrder: 4, children: [] },
  { id: 'nav-contact', label: 'Contact', url: '/contact', openInNewTab: false, isEnabled: true, sortOrder: 5, children: [] }
];

export const DEFAULT_HEADER_CTAS = {
  showLogin: true,
  loginLabel: 'Login',
  loginUrl: '/login',
  showPrimary: true,
  primaryLabel: 'Get Started',
  primaryUrl: '/register',
  secondaryDemoLabel: 'Request Demo',
  secondaryDemoUrl: '/request-demo'
};

export const DEFAULT_FOOTER_CONFIG = {
  showNewsletter: true,
  newsletterTitle: 'Hospitality & Product Updates',
  newsletterDescription: 'Receive practical guides on GST invoicing, faster kitchen turnarounds, and new VyaparBite releases.',
  columns: [
    {
      id: 'col-product',
      title: 'Product',
      links: [
        { id: 'fl-1', label: 'Products Overview', url: '/products' },
        { id: 'fl-2', label: 'Key Features', url: '/features' },
        { id: 'fl-3', label: 'Outlet Solutions', url: '/solutions' },
        { id: 'fl-4', label: 'Pricing Plans', url: '/pricing' },
        { id: 'fl-5', label: 'Request a Demo', url: '/request-demo' }
      ]
    },
    {
      id: 'col-resources',
      title: 'Resources',
      links: [
        { id: 'rl-1', label: 'Documentation', url: '/documentation' },
        { id: 'rl-2', label: 'Help Center', url: '/help-center' },
        { id: 'rl-3', label: 'Hospitality Blog', url: '/blog' },
        { id: 'rl-4', label: 'FAQ', url: '/faq' },
        { id: 'rl-5', label: 'Customer Support', url: '/support' }
      ]
    },
    {
      id: 'col-company',
      title: 'Company',
      links: [
        { id: 'cl-1', label: 'About Us', url: '/about' },
        { id: 'cl-2', label: 'Contact Sales', url: '/contact' },
        { id: 'cl-3', label: 'Book a Meeting', url: '/book-meeting' },
        { id: 'cl-4', label: 'Terms & Conditions', url: '/terms-and-conditions' },
        { id: 'cl-5', label: 'Privacy Policy', url: '/privacy-policy' }
      ]
    }
  ]
};

export const DEFAULT_SOCIAL_LINKS = [
  { id: 'soc-yt', platform: 'youtube', label: 'YouTube', url: 'https://youtube.com/@vyaparbite', isEnabled: true },
  { id: 'soc-li', platform: 'linkedin', label: 'LinkedIn', url: 'https://linkedin.com/company/vyaparbite', isEnabled: true },
  { id: 'soc-ig', platform: 'instagram', label: 'Instagram', url: 'https://instagram.com/vyaparbite', isEnabled: true },
  { id: 'soc-x', platform: 'twitter', label: 'X / Twitter', url: 'https://x.com/vyaparbite', isEnabled: true }
];

export const DEFAULT_HOME_SECTIONS = {
  hero: {
    eyebrow: 'Built for Indian Restaurants, Cafes, Bakeries & Cloud Kitchens',
    headline: 'Run Your Floor, Kitchen KOTs, and GST Billing from One Fast POS',
    subheadline:
      'Eliminate peak-hour bottlenecks with live floor tables, instant multi-station KOT routing, Indian CGST/SGST & IGST invoicing, split or hold payments, and role-safe analytics.',
    primaryCtaLabel: 'Start Free Trial',
    primaryCtaUrl: '/register',
    secondaryCtaLabel: 'Request Live Demo',
    secondaryCtaUrl: '/request-demo',
    highlights: [
      'No extra hardware lock-in — works on desktop, tablet & thermal printers',
      'Supports overnight 6 PM to 3 AM shifts cleanly',
      '58mm, 80mm thermal receipts & formal A4 GST invoices'
    ]
  },
  dashboardPreview: {
    eyebrow: 'Interactive Workspace Preview',
    title: 'Every counter and kitchen screen synchronized in real time',
    subtitle: 'Switch seamlessly between touch-friendly POS ordering, live Kitchen Display tickets, and daily revenue intelligence.',
    tabs: [
      {
        id: 'pos',
        label: 'POS Terminal',
        heading: 'Three-column rapid touch ordering with instant variant & add-on control',
        summary: 'Search dishes in milliseconds, attach customer GSTIN or CRM history, lock dining tables automatically, and split Cash/UPI/Card bills.'
      },
      {
        id: 'kds',
        label: 'Kitchen Display & KOT',
        heading: 'Zero missed orders across Main Kitchen, Tandoor, Bakery & Bar stations',
        summary: 'Incremental KOTs print only newly added quantities, show live ticket wait age alerts, and support both Grid and Stage Board layouts.'
      },
      {
        id: 'analytics',
        label: 'GST & Owner Reports',
        heading: 'Audit-ready CGST/SGST breakdowns, cashier reconciliation & hold ledgers',
        summary: 'Export CSV ledgers by date range, monitor discounts/voids, and inspect multi-branch staff performance from anywhere.'
      }
    ]
  },
  trustedLogos: {
    label: 'Trusted by growing dining brands & hospitality teams across India',
    brands: [
      { name: 'Spice Garden Kitchen', city: 'Bengaluru' },
      { name: 'Royal Tandoor House', city: 'Jaipur' },
      { name: 'Bistro 24x7', city: 'Pune' },
      { name: 'Malabar Coastal Curry', city: 'Kochi' },
      { name: 'Chai & Crumb Bakery', city: 'Delhi NCR' },
      { name: 'Dakshin Express QSR', city: 'Hyderabad' }
    ]
  },
  features: {
    eyebrow: 'Core Platform Capabilities',
    title: 'Engineered specifically for busy hospitality operations',
    subtitle: 'Every screen reduces cashier keystrokes while enforcing strict server-validated pricing and tax accuracy.',
    items: [
      { icon: 'receipt', title: 'Product-Wise GST & Flexible Tax Slabs', description: 'Configure 0%, 5%, 18%, or 40% GST slabs, intra-state CGST+SGST or inter-state IGST, round-off, and customizable service, packaging, and delivery fees.' },
      { icon: 'chef-hat', title: 'Incremental KOT & Late-Night Shift Cutoff', description: 'Route dish items to station printers or KDS screens, configure overnight operating hours like 6 PM – 3 AM without false midnight resets, and track 1-based lifetime serials.' },
      { icon: 'layout-grid', title: 'Smart Table Floor & QR Verification', description: 'Visual table occupancy status, guest transfers, order merging, encrypted QR verification badges, and bulk CSV floor imports.' },
      { icon: 'credit-card', title: 'Partial, Split & Hold Payments', description: 'Accept mixed Cash + UPI + Card settlements in one click, keep tables locked on partial bills, or release occupied tables cleanly while tracking hold dues.' },
      { icon: 'users', title: 'Customer 360 CRM & Staff Biodata HR', description: 'Track repeat guest top dishes and hold ledgers, plus manage complete staff onboarding, 1:1 cropped photos, and printable A4 employee biodata PDFs.' },
      { icon: 'bar-chart', title: 'High-Scale Reports & Audit Logs', description: 'Server-paginated timelines, interactive Bar, Line, Donut & Area charts across sales, categories, cashiers, discounts, voids, and tax filings.' }
    ]
  },
  benefits: {
    eyebrow: 'Why Restaurants Switch to VyaparBite',
    title: 'Measurable speed at the counter, zero leakage at closing',
    items: [
      { metric: '2.4x Faster', label: 'Table & Takeaway Billing', detail: 'Keyboard shortcuts (F2/F9/F10), quick-add items, and one-tap Bill & Pay trim queue times during weekend rushes.' },
      { metric: '100% Isolated', label: 'Strict Permission Boundaries', detail: 'Staff never alter past invoices without logged reasons; Cashiers, Captains, and Chefs see only what they need.' },
      { metric: 'Zero Math Errors', label: 'Decimal-Safe Server Totals', detail: 'Line discounts, bill discounts, tax inclusivity, and split payments recalculate deterministically on the backend.' }
    ]
  },
  howItWorks: {
    eyebrow: 'Simple Onboarding Workflow',
    title: 'Go live from signup to first printed KOT in under 15 minutes',
    steps: [
      { step: '01', title: 'Create Your Outlet Workspace', description: 'Register your restaurant code, pick your business type, and add branches & dining floor sections.' },
      { step: '02', title: 'Upload Menu, GST & Printers', description: 'Import categories, dishes, variants, add-ons, and 58mm/80mm/A4 print formats via CSV or dashboard.' },
      { step: '03', title: 'Add Staff & Start Billing', description: 'Issue cashier and kitchen logins with custom role permissions and begin taking live orders instantly.' }
    ]
  },
  screenshots: {
    eyebrow: 'Inside VyaparBite',
    title: 'Crafted interfaces for cashiers, chefs, and owners',
    cards: [
      { tag: 'POS Billing', title: 'Split & Hold Settlement Drawer', description: 'Split bills across UPI, Cash, and Card or place unpaid orders on hold with instant Customer ledger tracking.' },
      { tag: 'Thermal & A4 Print', title: 'GST Tax Invoice & Station KOT Slips', description: 'Switch effortlessly between 58mm/80mm thermal receipts and structured HSN 996331 A4 Tax Invoices.' },
      { tag: 'Staff & Activity Timeline', title: 'Server-Paginated Activity & Biodata PDFs', description: 'Inspect every cashier order, KOT print, and payment record filtered by IST date range.' }
    ]
  },
  integrations: {
    eyebrow: 'Hardware & Ecosystem Compatibility',
    title: 'Works seamlessly with your existing counter setup',
    items: [
      { name: '58mm & 80mm Thermal Printers', category: 'ESC/POS Browser Print', description: 'Compatible with Epson, Tvse, Star, and generic USB/Bluetooth thermal receipt printers.' },
      { name: 'A4 Laser & DeskJet Printers', category: 'Corporate & Event Invoices', description: 'Print HSN-compliant A4 tax invoices and downloadable staff biodata sheets.' },
      { name: 'UPI QR & Payment Terminals', category: 'Reconciled Settlements', description: 'Record UPI transaction references, card batch IDs, and multi-mode split totals.' },
      { name: 'Bulk CSV Imports & Exports', category: 'Excel & CA Workflows', description: 'Import menus, tables, customers, and staff or export itemized GST/payment CSVs.' },
      { name: 'Kitchen Display Tablets', category: 'Paperless KDS', description: 'Run live Kanban boards or ticket grids on any Android/iPad browser or kitchen monitor.' },
      { name: 'PostgreSQL Cloud Sync', category: 'Enterprise Grade Storage', description: 'Row-level isolated storage with S3/Supabase asset delivery and encrypted cookies.' }
    ]
  },
  stats: [
    { value: '99.95%', label: 'API Uptime Readiness' },
    { value: '< 1.2s', label: 'Average KOT Dispatch' },
    { value: '8+', label: 'GST & Channel Report Suites' },
    { value: '500/pg', label: 'Fast Paginated Ledger Rows' }
  ],
  testimonialsHeader: {
    eyebrow: 'Customer Stories',
    title: 'Trusted by busy kitchens across Indian cities',
    subtitle: 'See how cafe founders, QSR managers, and multi-hall dining owners streamline daily operations.'
  },
  pricingHeader: {
    eyebrow: 'Transparent Pricing',
    title: 'Predictable plans tailored to your outlet stage',
    subtitle: 'Start with a guided free trial. No hidden per-terminal commissions.'
  },
  faqHeader: {
    eyebrow: 'Frequently Asked Questions',
    title: 'Everything you want to know before getting started',
    subtitle: 'Practical answers on GST setup, overnight timings, thermal printers, and support.'
  },
  ctaBanner: {
    eyebrow: 'Ready to modernize your outlet?',
    title: 'Start taking faster orders and cleaner GST bills today',
    subtitle: 'Launch your restaurant trial in minutes or schedule a walkthrough tailored to your menu and floor layout.',
    primaryLabel: 'Get Started Free',
    primaryUrl: '/register',
    secondaryLabel: 'Book a Meeting',
    secondaryUrl: '/book-meeting'
  }
};

export const DEFAULT_SEO = {
  siteUrl: env.WEBSITE_URL.replace(/\/+$/, ''),
  defaultTitle: 'VyaparBite Restaurant POS — Complete Billing, KOT & Table Management Platform',
  defaultDescription:
    'Modern cloud restaurant POS for Indian restaurants, cafes, bakeries & cloud kitchens. Fast GST billing, Kitchen Display, overnight business-day reset, CRM & reports.',
  defaultOgImage: '',
  twitterHandle: '@vyaparbite',
  robotsIndex: true
};

const SEED_PAGES = [
  {
    slug: 'home',
    title: 'VyaparBite Restaurant POS — Billing, KOT & Table Management',
    pageType: 'core',
    summary: 'Complete hospitality POS, KDS, CRM, GST billing, and analytics platform.',
    seoTitle: 'VyaparBite Restaurant POS — Fast GST Billing, KOT & Table Management',
    metaDescription:
      'Run dining tables, takeaway & delivery orders, Kitchen Display tickets, Indian GST invoices, and staff HR in one modern restaurant POS platform.',
    metaKeywords: 'restaurant pos india, kot software, gst restaurant billing, kds system, dining table pos',
    sortOrder: 1,
    contentHtml: '<p>VyaparBite Restaurant POS unifies front-of-house ordering, station Kitchen Order Tickets, GST-compliant invoicing, customer hold ledgers, and staff management.</p>'
  },
  {
    slug: 'about',
    title: 'About VyaparBite Hospitality Technologies',
    pageType: 'core',
    summary: 'Built from ground reality to replace fragile desktop billing counters with reliable, cloud-backed hospitality infrastructure.',
    heroEyebrow: 'About Us',
    heroSubtitle: 'We build dependable software that helps independent and multi-outlet Indian restaurants operate with clarity, speed, and financial accuracy.',
    seoTitle: 'About Us — VyaparBite Restaurant POS',
    metaDescription: 'Learn how VyaparBite empowers restaurants, cafes, bakeries, and cloud kitchens across India with fast billing, clean GST accounting, and kitchen precision.',
    sortOrder: 2,
    contentHtml: `
      <h2>Why We Built VyaparBite</h2>
      <p>Hospitality teams spend peak dinner hours juggling dine-in table changes, takeaway queues, delivery pickups, and kitchen add-ons. Traditional billing software slows counters down, fails silently on unstable connections, or mixes daily kitchen numbers when shifts run past midnight.</p>
      <p>VyaparBite was architected from the ground up with isolated tenant security, decimal-exact GST calculations, configurable business-day cutoffs (such as 6:00 PM to 3:00 AM venues), and clean print outputs across 58mm thermal, 80mm thermal, and formal A4 invoices.</p>
      <h3>Our Core Engineering Principles</h3>
      <ul>
        <li><strong>Accuracy First:</strong> Every subtotal, item discount, service charge, and CGST/SGST/IGST split is verified server-side.</li>
        <li><strong>Speed for Staff:</strong> Desktop shortcuts, instant search, smart customer lookups, and one-tap Bill &amp; Pay save valuable seconds per order.</li>
        <li><strong>Owner Control:</strong> Granular role permissions ensure cashiers, captains, chefs, and managers see exactly what their role requires.</li>
      </ul>
    `
  },
  {
    slug: 'features',
    title: 'Platform Features Built for Busy Kitchens & Counters',
    pageType: 'core',
    summary: 'Explore POS ordering, station KOT routing, GST billing modes, split/hold settlements, CRM, HR, and analytics.',
    heroEyebrow: 'Complete Feature Suite',
    heroSubtitle: 'Every module works together out of the box—from table seating to CA-ready GST CSV exports.',
    seoTitle: 'Features — VyaparBite Restaurant POS',
    metaDescription: 'Discover incremental KOT tickets, business-day cutoff numbering, split & hold payments, Customer 360 CRM, staff biodata PDFs, and interactive reports.',
    sortOrder: 3,
    contentHtml: `
      <h2>Front-of-House POS &amp; Billing</h2>
      <ul>
        <li><strong>Three-Column Ergonomic Terminal:</strong> Category sidebar, customizable dish grid (with compact/comfortable/large density), and live cart ticket.</li>
        <li><strong>Customization &amp; Variants:</strong> Support Half/Full variants, spice/topping modifiers, quick kitchen note chips, and authorized price overrides.</li>
        <li><strong>Split, Partial &amp; Hold Settlements:</strong> Collect combined Cash + UPI + Card payments, hold bills while freeing or keeping dining tables, and track pending dues cleanly.</li>
      </ul>
      <h2>Kitchen Display (KDS) &amp; Dual KOT Numbering</h2>
      <ul>
        <li><strong>Incremental Station KOTs:</strong> Only un-sent item quantities go to Tandoor, Main Kitchen, or Bar stations.</li>
        <li><strong>Overnight Business-Day Cutoff:</strong> Daily KOT &amp; Order numbers reset cleanly at your custom closing cutoff (e.g., 4:00 AM for 6 PM – 3 AM venues) alongside 1-based lifetime running serials.</li>
        <li><strong>Stage Board &amp; Grid Modes:</strong> Track prep status from New to Preparing, Ready, and Completed with configurable late-ticket alerts.</li>
      </ul>
      <h2>People, CRM &amp; Compliance</h2>
      <ul>
        <li><strong>Customer 360 Ledger:</strong> Track guest visit frequency, top ordered dishes, hold dues settled by date range, and GSTIN records.</li>
        <li><strong>Staff HR &amp; Biodata PDFs:</strong> Store identity, Aadhaar/PAN, shift timing, salary, 1:1 cropped photos, and export printable A4 employee biodata sheets.</li>
      </ul>
    `
  },
  {
    slug: 'products',
    title: 'The VyaparBite Product Ecosystem',
    pageType: 'core',
    summary: 'Three synchronized experiences: Restaurant POS Terminal, Kitchen Display Screen, and Multi-Branch Owner Back-Office.',
    heroEyebrow: 'Products',
    heroSubtitle: 'One unified platform powering front counters, kitchen passes, and executive oversight.',
    seoTitle: 'Products — VyaparBite POS, KDS & Owner Analytics',
    metaDescription: 'Explore VyaparBite POS Billing Terminal, Paperless Kitchen Display System, Thermal Print Engine, and Owner Back-Office Analytics.',
    sortOrder: 4,
    contentHtml: `
      <h2 id="pos">1. VyaparBite POS Terminal</h2>
      <p>Fast, touch-ready ordering across Dine-In, Takeaway, and Delivery channels with real-time floor lock safety, customer CRM capture, and instant GST receipt printing.</p>
      <h2 id="kds">2. Kitchen Display &amp; Station Ticket Router</h2>
      <p>Dedicated chef screens synchronized to counter edits, displaying order source, table tags, modifiers, kitchen notes, and real-time prep durations.</p>
      <h2 id="backoffice">3. Owner Back-Office &amp; Reports Suite</h2>
      <p>Manage multiple branches, tax slabs, packaging/delivery fees, menu imports, staff biodata profiles, and deep interactive analytics charts from any laptop or tablet.</p>
    `
  },
  {
    slug: 'solutions',
    title: 'Tailored Solutions for Every Food Business Format',
    pageType: 'core',
    summary: 'Adaptable workflows for fine dining, cafes, bakeries, QSR counters, and multi-brand cloud kitchens.',
    heroEyebrow: 'Industry Solutions',
    heroSubtitle: 'Configure your POS landing view, tap behavior, tax rules, and shift timings to match how your team actually serves.',
    seoTitle: 'Restaurant & Hospitality Solutions — VyaparBite POS',
    metaDescription: 'See how full-service restaurants, cafes, bakeries, QSR counters, and late-night lounges run efficiently on VyaparBite.',
    sortOrder: 5,
    contentHtml: `
      <h2>Full-Service Dine-In Restaurants &amp; Lounges</h2>
      <p>Manage floor sections, table transfers, order merges, partial settlement while keeping tables occupied, and late-night 6 PM to 3 AM business-day counter resets.</p>
      <h2>Quick Service Restaurants (QSR), Cafes &amp; Bakeries</h2>
      <p>Switch POS default landing view directly to Quick Menu with one-tap item addition, compact dense tiles, instant Order Tokens, and UPI default checkout.</p>
      <h2>Cloud Kitchens &amp; Delivery Hubs</h2>
      <p>Route orders straight into station KDS boards, apply packaging charges and distance delivery rules automatically, and export daily channel breakdowns.</p>
    `
  },
  {
    slug: 'pricing',
    title: 'Simple, Transparent Outlet Pricing',
    pageType: 'core',
    summary: 'Straightforward subscription plans scaled by users, branches, tables, and monthly order capacity.',
    heroEyebrow: 'Plans & Pricing',
    heroSubtitle: 'Every plan includes GST billing, incremental KOTs, reports, and isolated tenant data security.',
    seoTitle: 'Pricing Plans — VyaparBite Restaurant POS',
    metaDescription: 'Compare VyaparBite Restaurant POS plans with transparent INR pricing, free trial onboarding, multi-branch options, and full GST & KOT features.',
    sortOrder: 6,
    contentHtml: '<p>Choose the plan aligned with your current outlet footprint and upgrade seamlessly whenever you add new branches, tables, or cashier terminals.</p>'
  },
  {
    slug: 'contact',
    title: 'Contact Our Product & Hospitality Team',
    pageType: 'core',
    summary: 'Questions about GST billing, multi-branch rollout, CSV menu migration, or enterprise support? Reach out directly.',
    heroEyebrow: 'Contact Us',
    heroSubtitle: 'Talk directly with our hospitality onboarding specialists—no automated ticketing mazes.',
    seoTitle: 'Contact Us — VyaparBite Restaurant POS',
    metaDescription: 'Get in touch with VyaparBite sales and onboarding specialists via phone, WhatsApp, email, or the inquiry form.',
    sortOrder: 7,
    contentHtml: '<p>Fill out the inquiry form or reach us directly via phone, WhatsApp, or email during business hours. All submissions go straight to our onboarding desk for timely follow-up.</p>'
  },
  {
    slug: 'faq',
    title: 'Frequently Asked Questions',
    pageType: 'core',
    summary: 'Clear answers covering printers, GST modes, offline resilience guidelines, overnight timings, and data security.',
    heroEyebrow: 'FAQ',
    heroSubtitle: 'Everything restaurant owners and accountants commonly ask before switching.',
    seoTitle: 'FAQ — VyaparBite Restaurant POS',
    metaDescription: 'Find answers about VyaparBite thermal printer support, CGST/SGST & IGST invoicing, overnight 6 PM–3 AM resets, and trial onboarding.',
    sortOrder: 8,
    contentHtml: '<p>Browse categorized answers below. Need custom workflow advice? Book a live demo or contact our support team anytime.</p>'
  },
  {
    slug: 'documentation',
    title: 'Documentation & Setup Guides',
    pageType: 'core',
    summary: 'Step-by-step product documentation covering GST configuration, CSV bulk uploads, thermal printer setup, and KDS workflows.',
    heroEyebrow: 'Documentation',
    heroSubtitle: 'Practical guides for owners, managers, cashiers, and kitchen leads.',
    seoTitle: 'Documentation & User Guides — VyaparBite POS',
    metaDescription: 'Official VyaparBite setup guides for 58mm/80mm/A4 printing, GST pricing modes, CSV templates, and business-day cutoff configuration.',
    sortOrder: 9,
    sectionsJson: [
      { title: 'Quick Start & Onboarding', slug: 'onboarding', description: 'Configure outlet address, GSTIN, default GST slabs, and branch codes in 5 minutes.', items: ['Account Registration & Outlet Code', 'Setting Up Dining Hall & Tables via CSV', 'Creating Cashier, Captain & Chef Roles'] },
      { title: 'Billing, GST & Charges Rules', slug: 'gst-billing', description: 'Master Included vs Excluded vs Product-Wise GST modes plus Service, Packaging & Delivery fees.', items: ['Intra-State (CGST+SGST) vs Inter-State (IGST)', 'HSN 996331 A4 Tax Invoices', 'Partial Payments, Split Mode & Payment Holds'] },
      { title: 'KOT Routing & Overnight Cutoffs', slug: 'kot-kds', description: 'Configure multi-station prep flows and daily counter reset times.', items: ['Station Printer Mapping (Tandoor, Kitchen, Bar)', 'Overnight Shifts (6 PM – 3 AM Reset Cutoff)', 'Daily Token # vs 0-Based Continuous Serial #'] },
      { title: 'Hardware & Thermal Printing', slug: 'printing', description: 'Seamless browser printing with zero page clutter across 58mm, 80mm, and A4 formats.', items: ['Setting Paper Width Defaults', 'Reprint Watermark Controls', 'A4 Staff Biodata PDF Generation'] }
    ],
    contentHtml: '<p>Use the structured modules above to configure every part of your restaurant workspace accurately.</p>'
  },
  {
    slug: 'help-center',
    title: 'Help Center',
    pageType: 'core',
    summary: 'Troubleshooting playbooks and quick answers for counter staff, managers, and system admins.',
    heroEyebrow: 'Help Center',
    heroSubtitle: 'Solve everyday operational questions quickly without interrupting service.',
    seoTitle: 'Help Center — VyaparBite Restaurant POS',
    metaDescription: 'Quick troubleshooting guides for KOT reprints, voiding billed items, settling customer hold bills, and resetting staff passwords.',
    sortOrder: 10,
    contentHtml: `
      <h2>Common Operational Guides</h2>
      <h3>How do I settle multiple pending Hold Orders for a regular customer?</h3>
      <p>Open <strong>Customers &rarr; View Customer 360 &rarr; Hold Orders</strong>, filter by date range if needed, select the open invoices or click <strong>Settle All</strong>, and record a single UPI, Cash, or Card payment.</p>
      <h3>How do I void an item after a KOT has already been sent?</h3>
      <p>Managers and authorized staff can reduce quantities or cancel KOT-sent items inside the order cart with a mandatory void reason—creating an immutable entry in both the Kitchen Display cancellation feed and Audit Log.</p>
      <h3>Why did my midnight order continue the evening counter sequence?</h3>
      <p>If your Daily Reset Cutoff in <strong>POS Settings</strong> is set to 4:00 AM (recommended for 6 PM – 3 AM venues), orders between 12:00 AM and 3:59 AM remain on the active business day until closing finishes.</p>
    `
  },
  {
    slug: 'support',
    title: 'Dedicated Hospitality Support',
    pageType: 'core',
    summary: 'Reach priority phone, WhatsApp, or email support with your Restaurant Code for fast resolution.',
    heroEyebrow: 'Support Desk',
    heroSubtitle: 'Real engineers and POS specialists ready to help your outlet stay online through peak service hours.',
    seoTitle: 'Customer Support — VyaparBite Restaurant POS',
    metaDescription: 'Submit a priority support ticket or connect via WhatsApp and phone with the VyaparBite Restaurant POS engineering support desk.',
    sortOrder: 11,
    contentHtml: '<p>When submitting a support request, please include your Restaurant Code and a short description of the screen or invoice number so our specialists can assist faster.</p>'
  },
  {
    slug: 'request-demo',
    title: 'Request a Personalized POS Walkthrough',
    pageType: 'core',
    summary: 'See live POS ordering, incremental KOTs, A4 tax invoices, and multi-outlet analytics tailored to your menu.',
    heroEyebrow: 'Live Product Demo',
    heroSubtitle: 'A 20-minute guided walkthrough focused on your restaurant format, printer hardware, and GST setup.',
    seoTitle: 'Request a Demo — VyaparBite Restaurant POS',
    metaDescription: 'Schedule a live walkthrough of VyaparBite POS, Kitchen Display, GST billing, and Customer CRM for your restaurant or cafe.',
    sortOrder: 12,
    contentHtml: '<p>Share your outlet details below and our product specialist will prepare a customized live environment matching your restaurant workflow.</p>'
  },
  {
    slug: 'book-meeting',
    title: 'Book an Onboarding or Enterprise Consultation',
    pageType: 'core',
    summary: 'Pick a convenient date and IST time slot for multi-branch planning, CSV migration, or custom setup.',
    heroEyebrow: 'Book a Meeting',
    heroSubtitle: 'Connect one-on-one with our rollout architects for multi-outlet deployments and custom configurations.',
    seoTitle: 'Book a Meeting — VyaparBite Restaurant POS',
    metaDescription: 'Choose your preferred date and time slot to meet the VyaparBite implementation team.',
    sortOrder: 13,
    contentHtml: '<p>Select your preferred date, time slot, and team size below to schedule a direct onboarding call.</p>'
  },
  // All 8 Legal Pages
  {
    slug: 'privacy-policy',
    title: 'Privacy Policy',
    pageType: 'legal',
    summary: 'How VyaparBite collects, stores, isolates, and protects restaurant account and operational data.',
    heroEyebrow: 'Legal Documentation',
    heroSubtitle: 'Effective Date: 1 December 2026 · Applies to VyaparBite public website and POS platform.',
    seoTitle: 'Privacy Policy — VyaparBite Restaurant POS',
    metaDescription: 'Read VyaparBite Hospitality Technologies privacy policy detailing data isolation, security controls, and user rights.',
    sortOrder: 21,
    contentHtml: `
      <h2>1. Information We Collect</h2>
      <p>We collect information directly provided during restaurant registration, outlet configuration, customer inquiries, demo requests, and operational POS billing—such as business name, GSTIN, contact details, staff records, menu catalogs, and transactional audit entries.</p>
      <h2>2. Multi-Tenant Data Isolation</h2>
      <p>Each restaurant tenant operates within strict PostgreSQL Row Level Security boundaries. Operational orders, invoices, staff profiles, and customer records belonging to one outlet are never exposed to other outlets.</p>
      <h2>3. Use of Information</h2>
      <p>Data is processed solely to provide POS billing, Kitchen Display operations, GST reporting, customer support, subscription administration, and security monitoring (including rate limiting and audit trails).</p>
      <h2>4. Data Security &amp; Retention</h2>
      <p>We enforce hashed passwords using bcrypt, HTTP-only signed refresh cookies, TLS encryption in transit, and validated file uploads. You may request export or deletion of inquiry records via our support email.</p>
    `
  },
  {
    slug: 'terms-and-conditions',
    title: 'Terms and Conditions',
    pageType: 'legal',
    summary: 'Terms governing use of the VyaparBite website, restaurant POS platform, and subscription plans.',
    heroEyebrow: 'Legal Documentation',
    heroSubtitle: 'Effective Date: 1 December 2026',
    seoTitle: 'Terms and Conditions — VyaparBite Restaurant POS',
    metaDescription: 'Review the terms and conditions governing subscription plans, billing accuracy, and acceptable use of VyaparBite POS.',
    sortOrder: 22,
    contentHtml: `
      <h2>1. Platform Access &amp; Accounts</h2>
      <p>Account owners are responsible for safeguarding administrator credentials and assigning accurate role permissions to cashiers, captains, managers, and kitchen staff.</p>
      <h2>2. GST &amp; Regulatory Verification</h2>
      <p>VyaparBite provides flexible GST rates, CGST/SGST/IGST calculations, and invoice numbering templates configurable by each business. Restaurant owners must verify tax rates, HSN codes, and statutory compliance with a qualified Chartered Accountant.</p>
      <h2>3. Subscriptions &amp; Plan Limits</h2>
      <p>Subscription plans specify user, branch, dining table, and monthly order capacities. Exceeding limits prompts plan upgrade; grace periods apply before workspace restrictions take effect.</p>
      <h2>4. Limitation of Liability</h2>
      <p>While we maintain high reliability, VyaparBite is provided on a commercially reasonable availability basis without liability for indirect business losses arising from local power, network, or hardware outages.</p>
    `
  },
  {
    slug: 'cookie-policy',
    title: 'Cookie Policy',
    pageType: 'legal',
    summary: 'How essential session cookies and theme preference cookies operate across our platform.',
    heroEyebrow: 'Legal Documentation',
    heroSubtitle: 'Effective Date: 1 December 2026',
    seoTitle: 'Cookie Policy — VyaparBite Restaurant POS',
    metaDescription: 'Learn how VyaparBite uses strictly necessary authentication and display preference cookies without third-party ad tracking.',
    sortOrder: 23,
    contentHtml: `
      <h2>1. Strictly Necessary Cookies</h2>
      <p>VyaparBite uses secure HTTP-only session cookies to maintain authenticated POS and Super Admin sessions cleanly and protect against unauthorized token access.</p>
      <h2>2. Interface Preferences</h2>
      <p>We store light or dark theme preferences cleanly so pages render comfortably in bright dining counters or dim evening bars without flash.</p>
      <h2>3. Managing Cookies</h2>
      <p>You can clear or restrict cookies in browser settings at any time; disabling strictly necessary session cookies prevents signing in to authenticated consoles.</p>
    `
  },
  {
    slug: 'refund-cancellation-policy',
    title: 'Refund and Cancellation Policy',
    pageType: 'legal',
    summary: 'Guidelines for restaurant subscription renewals, plan downgrades, and refund eligibility.',
    heroEyebrow: 'Legal Documentation',
    heroSubtitle: 'Effective Date: 1 December 2026',
    seoTitle: 'Refund and Cancellation Policy — VyaparBite Restaurant POS',
    metaDescription: 'Understand subscription cancellation windows, trial periods, and refund processing timelines at VyaparBite.',
    sortOrder: 24,
    contentHtml: `
      <h2>1. Free Trial Period</h2>
      <p>New restaurant registrations begin with a complimentary trial period so owners can test menus, KOT routing, thermal printing, and GST reports risk-free prior to paid billing.</p>
      <h2>2. Subscription Cancellation</h2>
      <p>Paid plans may be cancelled prior to the next renewal cycle by contacting platform support with your Restaurant Code. Access remains active until the paid term concludes.</p>
      <h2>3. Refund Eligibility</h2>
      <p>Duplicate payment charges or verified billing errors are refunded in full within 7–10 business days back to the original payment method. Partial-month usage refunds are evaluated case-by-case within 7 days of initial activation.</p>
    `
  },
  {
    slug: 'disclaimer',
    title: 'Disclaimer',
    pageType: 'legal',
    summary: 'Important notices regarding restaurant tax filings, hardware compatibility, and operational responsibility.',
    heroEyebrow: 'Legal Documentation',
    heroSubtitle: 'Effective Date: 1 December 2026',
    seoTitle: 'Disclaimer — VyaparBite Restaurant POS',
    metaDescription: 'Legal disclaimer clarifying tax calculation responsibility and third-party printer compatibility.',
    sortOrder: 25,
    contentHtml: `
      <h2>Tax &amp; Accounting Notice</h2>
      <p>VyaparBite generates invoices, GST breakdowns, and reports based strictly on menu tax slabs, HSN settings, and pricing rules entered by your restaurant. VyaparBite is not a chartered accountancy or government GST portal filing service; businesses should consult tax advisors before submitting statutory returns.</p>
      <h2>Hardware &amp; Network Connectivity</h2>
      <p>Printing depends on OS drivers and thermal hardware supplied by the restaurant. Always verify sample 58mm, 80mm, and A4 test prints during onboarding.</p>
    `
  },
  {
    slug: 'shipping-delivery-policy',
    title: 'Shipping and Delivery Policy',
    pageType: 'legal',
    summary: 'Instant digital provisioning timelines and hardware guidance (no physical courier dispatch required for software).',
    heroEyebrow: 'Legal Documentation',
    heroSubtitle: 'Effective Date: 1 December 2026',
    seoTitle: 'Shipping and Delivery Policy — VyaparBite Restaurant POS',
    metaDescription: 'Details on digital cloud activation timelines for VyaparBite software subscriptions.',
    sortOrder: 26,
    contentHtml: `
      <h2>Digital Account Activation</h2>
      <p>VyaparBite Restaurant POS is a digitally delivered cloud software platform. Upon registration or subscription confirmation, tenant workspaces and login credentials are provisioned immediately within minutes—no physical shipping charges or courier delays apply.</p>
      <h2>Optional Onboarding Assistance</h2>
      <p>Menu CSV setup and remote thermal printer calibration sessions are delivered online according to the scheduled meeting slot selected by your team.</p>
    `
  },
  {
    slug: 'acceptable-use-policy',
    title: 'Acceptable Use Policy',
    pageType: 'legal',
    summary: 'Security standards, prohibited conduct, and responsible platform usage guidelines.',
    heroEyebrow: 'Legal Documentation',
    heroSubtitle: 'Effective Date: 1 December 2026',
    seoTitle: 'Acceptable Use Policy — VyaparBite Restaurant POS',
    metaDescription: 'Permitted and prohibited uses of VyaparBite POS terminals, APIs, file uploads, and public forms.',
    sortOrder: 27,
    contentHtml: `
      <h2>Responsible Platform Conduct</h2>
      <p>Users agree not to probe authentication endpoints with automated brute-force scripts, upload malicious executables or deceptive files, impersonate other outlets, or disrupt service availability for fellow restaurants.</p>
      <h2>Enforcement</h2>
      <p>Accounts violating security policies or conducting fraudulent billing activity may be temporarily suspended pending investigation by the Platform Administrator.</p>
    `
  },
  {
    slug: 'data-processing-policy',
    title: 'Data Processing Policy',
    pageType: 'legal',
    summary: 'Data controller and processor responsibilities for restaurant guest CRM and employee records.',
    heroEyebrow: 'Legal Documentation',
    heroSubtitle: 'Effective Date: 1 December 2026',
    seoTitle: 'Data Processing Policy — VyaparBite Restaurant POS',
    metaDescription: 'Technical and organizational safeguards governing personal data processed within VyaparBite.',
    sortOrder: 28,
    contentHtml: `
      <h2>1. Roles &amp; Scope</h2>
      <p>Each registered restaurant remains the Data Controller for its customer CRM contacts, order records, and employee biodata profiles. VyaparBite processes this information solely on the tenant’s instructions via the POS and Admin applications.</p>
      <h2>2. Security Measures</h2>
      <p>Technical safeguards include tenant-scoped Row Level Security, role-based access permissions, sanitized HTML outputs, encrypted session credentials, and immutable financial invoice records.</p>
    `
  }
];

const SEED_BLOG_CATEGORIES = [
  { name: 'Kitchen & POS Operations', slug: 'kitchen-operations', description: 'Speeding up KOT turnaround, table turnover, and rush-hour billing.', sortOrder: 1 },
  { name: 'GST & Restaurant Finance', slug: 'gst-finance', description: 'Practical Indian GST invoicing, CGST/SGST rules, and cash reconciliation.', sortOrder: 2 },
  { name: 'Product Updates', slug: 'product-updates', description: 'New releases, workflow enhancements, and terminal improvements.', sortOrder: 3 },
  { name: 'Hospitality Growth', slug: 'hospitality-growth', description: 'Customer retention, repeat dining ledgers, and multi-branch scaling.', sortOrder: 4 }
];

const SEED_BLOG_TAGS = [
  { name: 'GST Billing', slug: 'gst-billing' },
  { name: 'KOT & KDS', slug: 'kot-kds' },
  { name: 'Thermal Printing', slug: 'thermal-printing' },
  { name: 'Late-Night Shifts', slug: 'late-night-shifts' },
  { name: 'Customer CRM', slug: 'customer-crm' },
  { name: 'Cafe & QSR', slug: 'cafe-qsr' }
];

const SEED_BLOG_POSTS = [
  {
    categorySlug: 'kitchen-operations',
    slug: 'managing-6pm-to-3am-restaurant-shifts-without-kot-resets',
    title: 'How Late-Night Indian Restaurants Prevent Midnight KOT Counter Resets',
    excerpt: 'Why restarting KOT numbers at 12:00 AM confuses chefs—and how configurable business-day cutoff timings keep 6 PM to 3 AM service running cleanly.',
    authorName: 'Arjun Nair',
    authorRole: 'Lead Hospitality Systems Architect',
    readingTimeMinutes: 5,
    isFeatured: true,
    tags: ['kot-kds', 'late-night-shifts'],
    seoTitle: 'Prevent Midnight KOT Resets in 6 PM – 3 AM Restaurants | VyaparBite',
    metaDescription: 'Configure overnight business-day cutoffs cleanly so KOT and Order token numbers stay unified through late-night dinner and bar rushes.',
    contentHtml: `
      <h2>The 12:00 AM Problem in Indian Nightlife &amp; Late Dining</h2>
      <p>Across Bengaluru, Mumbai, Delhi NCR, and Pune, late-night cafes, dhabas, and dining lounges commonly serve from 6:00 PM until 3:00 AM. Standard software tied to raw calendar dates resets KOT and Order numbers right at midnight—suddenly creating two #1 tickets during the busiest rush.</p>
      <h2>Dual Numbering: Daily Main Ticket + Continuous Running Serial</h2>
      <p>VyaparBite solves this permanently with two synchronized mechanics:</p>
      <ul>
        <li><strong>Configurable Business-Day Cutoff:</strong> Set opening time (18:00), closing time (03:00), and reset cutoff (04:00 AM IST). Any order placed at 1:45 AM stays seamlessly on the same business shift.</li>
        <li><strong>Always-Unique Lifetime Serial (#1, #2, #3...):</strong> Even as daily KOTs reset to 1 each morning/afternoon, every order and KOT carries a day-independent serial for unambiguous audit lookup.</li>
      </ul>
      <p>Meanwhile, GST Tax Invoices remain strictly uninterrupted so accounting teams stay 100% compliant.</p>
    `
  },
  {
    categorySlug: 'gst-finance',
    slug: 'gst-included-vs-excluded-vs-product-wise-restaurant-menus',
    title: 'GST Included vs Excluded vs Product-Wise Menus: Complete Guide for Outlets',
    excerpt: 'Understand when bakeries, QSR counters, and dine-in restaurants should configure tax-inclusive pricing versus tax-exclusive GST slabs.',
    authorName: 'Meera Deshmukh',
    authorRole: 'Hospitality Finance Specialist',
    readingTimeMinutes: 6,
    isFeatured: false,
    tags: ['gst-billing'],
    seoTitle: 'GST Included vs Excluded vs Product-Wise Guide for Indian Restaurants',
    metaDescription: 'Learn how 5% restaurant GST, MRP-inclusive packaged beverages, and HSN 996331 invoices work smoothly in VyaparBite POS.',
    contentHtml: `
      <h2>Choosing the Right Menu Pricing Mode</h2>
      <p>Most QSR counters prefer displaying round menu prices (e.g., ₹200 inclusive of 5% GST) so walk-in customers pay exact change. Fine dining venues often apply 5% GST on top of base menu prices.</p>
      <p>However, cafés and bakeries often sell bottled MRP beverages (tax-inclusive) alongside fresh dishes (tax-exclusive). Setting GST Pricing Mode to <strong>Product-Wise</strong> lets every item follow its exact statutory rule while breaking down CGST, SGST, or IGST accurately on thermal and A4 tax invoices.</p>
    `
  },
  {
    categorySlug: 'product-updates',
    slug: 'customer-360-hold-order-ledgers-and-staff-biodata-pdfs',
    title: 'Introducing Customer 360 Hold Ledgers & Printable Staff Biodata Sheets',
    excerpt: 'Track repeat guest top dishes, clear held bills effortlessly across date ranges, and export HR-ready A4 staff biodata PDFs.',
    authorName: 'VyaparBite Product Team',
    authorRole: 'Product & Design',
    readingTimeMinutes: 4,
    isFeatured: false,
    tags: ['customer-crm', 'thermal-printing'],
    seoTitle: 'Customer 360 Hold Ledgers & Staff Biodata PDFs | VyaparBite Update',
    metaDescription: 'Explore VyaparBite latest upgrades: hold payment settlement by date range, Customer Activity Timelines, and 1:1 cropped Staff Biodata PDFs.',
    contentHtml: `
      <h2>Clear Hold Bills Faster While Turning Tables</h2>
      <p>Waitstaff no longer need to keep a table blocked while regular corporate guests settle bills at reception later. Choose <strong>Hold &amp; Free Table</strong> at checkout and settle one or multiple pending hold bills together inside Customer 360.</p>
      <h2>Structured Staff Onboarding &amp; Auditability</h2>
      <p>Managers can capture emergency contacts, IDs, shifts, and 1:1 cropped photos in a clean form, export formatted A4 biodata PDFs, and inspect paginated Activity Logs for every employee.</p>
    `
  },
  {
    categorySlug: 'hospitality-growth',
    slug: 'speeding-up-58mm-80mm-thermal-kitchen-and-counter-printing',
    title: 'Optimizing 58mm & 80mm Thermal Receipts for Sub-Second Peak Billing',
    excerpt: 'Practical formatting habits that make thermal bills crisp for guests and easy for kitchen expediters to read under bright pass lamps.',
    authorName: 'Rohan Kulkarni',
    authorRole: 'Hardware & Rollout Lead',
    readingTimeMinutes: 4,
    isFeatured: false,
    tags: ['thermal-printing', 'cafe-qsr'],
    seoTitle: '58mm & 80mm Thermal Receipt Setup Guide for Restaurants',
    metaDescription: 'Best practices for configuring header branding, station KOT slips, reprint watermarks, and paper widths in VyaparBite.',
    contentHtml: `
      <h2>Separate Layouts for Chefs vs Guests</h2>
      <p>Kitchen tickets never need GST breakdowns or rupee totals—they need bold dish names, variant pills, modifiers, table numbers, and clear item notes. Keeping KOT layouts focused eliminates plating delays.</p>
    `
  }
];

const SEED_TESTIMONIALS = [
  {
    authorName: 'Karthik Reddy',
    authorRole: 'Founder & Managing Partner',
    companyName: 'Spice Garden Kitchen',
    city: 'Bengaluru',
    quote: 'Moving our 28-table hall to VyaparBite cut weekend billing bottlenecks immediately. Station KOTs reach Tandoor and Bar separately without extra clicks, and our CA loves the clean HSN 996331 reports.',
    rating: 5,
    sortOrder: 1
  },
  {
    authorName: 'Ananya Verma',
    authorRole: 'Owner',
    companyName: 'Chai & Crumb Artisan Bakery',
    city: 'New Delhi',
    quote: 'Product-wise GST lets us keep packaged brownies inclusive while fresh café platters calculate GST neatly on top. New cashiers learned the Quick Menu terminal in ten minutes.',
    rating: 5,
    sortOrder: 2
  },
  {
    authorName: 'Vikram Singh Rathore',
    authorRole: 'Operations Director',
    companyName: 'Royal Tandoor House',
    city: 'Jaipur',
    quote: 'We operate 6 PM to 3 AM on weekends. Having daily KOTs reset at 4 AM while maintaining an uninterrupted lifetime serial completely solved our midnight ticket confusion.',
    rating: 5,
    sortOrder: 3
  },
  {
    authorName: 'Neha Deshpande',
    authorRole: 'Co-Founder',
    companyName: 'Bistro 24x7',
    city: 'Pune',
    quote: 'Customer 360 and Hold Bill tracking make handling corporate regulars effortless. Our staff settle group invoices at the counter in seconds while freeing tables immediately.',
    rating: 5,
    sortOrder: 4
  },
  {
    authorName: 'Faisal Mohammed',
    authorRole: 'Kitchen & Ops Head',
    companyName: 'Malabar Coastal Curry',
    city: 'Kochi',
    quote: 'Switching KDS between Grid cards and the Kanban Board keeps both our expediters and pass supervisors aligned during peak Sunday lunch.',
    rating: 5,
    sortOrder: 5
  },
  {
    authorName: 'Sandeep Agarwal',
    authorRole: 'Franchise Manager',
    companyName: 'Dakshin Express QSR',
    city: 'Hyderabad',
    quote: 'Bulk CSV uploads for menu updates and dining tables saved days of manual setup, and role-based restrictions give us complete peace of mind across shifts.',
    rating: 5,
    sortOrder: 6
  }
];

const SEED_FAQS = [
  {
    category: 'GST & Billing',
    question: 'Does VyaparBite support both 5% non-AC/standard GST and item-wise MRP/GST slabs?',
    answer: 'Yes. In Settings -> GST & Billing Rules you can configure multiple tax slabs (0%, 5%, 18%, 40%), switch between Intra-State (CGST + SGST) and Inter-State (IGST), and manage Product-Wise Included or Excluded GST on each dish.',
    sortOrder: 1
  },
  {
    category: 'Kitchen & Timings',
    question: 'Our restaurant stays open from 6:00 PM to 3:00 AM. Will KOT numbers reset at 12:00 AM?',
    answer: 'No. Inside POS Settings you can configure your Opening Time (18:00), Closing Time (03:00), and Daily Reset Cutoff (e.g., 04:00 AM IST). Orders placed past midnight stay on the active business day until the cutoff passes, while Invoice numbers remain strictly uninterrupted.',
    sortOrder: 2
  },
  {
    category: 'Printing & Hardware',
    question: 'Which printers work with VyaparBite Restaurant POS?',
    answer: 'VyaparBite formats receipts natively for 58mm thermal, 80mm thermal, and A4 sheets directly through standard desktop and tablet printer drivers—no proprietary thermal bridge licensing required.',
    sortOrder: 3
  },
  {
    category: 'Payments & Tables',
    question: 'Can cashiers accept split Cash + UPI payments or place a bill on hold?',
    answer: 'Yes. The billing drawer supports single-mode and split multi-mode payments, partial payments that keep dine-in tables locked, and Hold Payments with the option to either keep the table occupied or free it for new guests.',
    sortOrder: 4
  },
  {
    category: 'Security & Staff',
    question: 'How is outlet data secured and separated across restaurants?',
    answer: 'Every outlet runs inside an isolated tenant boundary enforced both at the API authentication layer and PostgreSQL Row Level Security. Owners configure exact Cashier, Captain, Kitchen, and Manager permissions.',
    sortOrder: 5
  },
  {
    category: 'Setup & Migration',
    question: 'Can we import our existing menu items, tables, customers, and staff quickly?',
    answer: 'Yes. Downloadable CSV templates are built directly into Menu, Dining Tables, Customers, and Staff pages so you can upload hundreds of items in seconds.',
    sortOrder: 6
  }
];

async function insertWebsiteSeedData(client: PoolClient): Promise<void> {
  await client.query(
    `INSERT INTO website_settings (
      id, header_nav, header_ctas, footer_config, social_links, home_sections, default_seo
    ) VALUES (1, $1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb)
    ON CONFLICT (id) DO NOTHING`,
    [
      JSON.stringify(DEFAULT_HEADER_NAV),
      JSON.stringify(DEFAULT_HEADER_CTAS),
      JSON.stringify(DEFAULT_FOOTER_CONFIG),
      JSON.stringify(DEFAULT_SOCIAL_LINKS),
      JSON.stringify(DEFAULT_HOME_SECTIONS),
      JSON.stringify(DEFAULT_SEO)
    ]
  );

  for (const p of SEED_PAGES) {
    await client.query(
      `INSERT INTO website_pages (
        slug, title, page_type, summary, content_html, hero_eyebrow, hero_subtitle,
        sections_json, is_published, sort_order, seo_title, meta_description, meta_keywords
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, TRUE, $9, $10, $11, $12)
      ON CONFLICT (slug) DO NOTHING`,
      [
        p.slug,
        p.title,
        p.pageType,
        p.summary,
        p.contentHtml.trim(),
        (p as any).heroEyebrow ?? null,
        (p as any).heroSubtitle ?? null,
        JSON.stringify((p as any).sectionsJson || []),
        p.sortOrder,
        p.seoTitle,
        p.metaDescription,
        (p as any).metaKeywords ?? null
      ]
    );
  }

  const categoryMap = new Map<string, string>();
  for (const c of SEED_BLOG_CATEGORIES) {
    const r = await client.query<{ id: string }>(
      `INSERT INTO website_blog_categories (name, slug, description, sort_order)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [c.name, c.slug, c.description, c.sortOrder]
    );
    categoryMap.set(c.slug, r.rows[0].id);
  }

  for (const t of SEED_BLOG_TAGS) {
    await client.query(
      `INSERT INTO website_blog_tags (name, slug) VALUES ($1, $2) ON CONFLICT (slug) DO NOTHING`,
      [t.name, t.slug]
    );
  }

  for (let i = 0; i < SEED_BLOG_POSTS.length; i += 1) {
    const post = SEED_BLOG_POSTS[i];
    await client.query(
      `INSERT INTO website_blog_posts (
        category_id, slug, title, excerpt, content_html, author_name, author_role,
        tags, reading_time_minutes, status, published_at, is_featured, seo_title, meta_description
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, 'published', NOW() - ($10 || ' days')::INTERVAL, $11, $12, $13)
      ON CONFLICT (slug) DO NOTHING`,
      [
        categoryMap.get(post.categorySlug) ?? null,
        post.slug,
        post.title,
        post.excerpt,
        post.contentHtml.trim(),
        post.authorName,
        post.authorRole,
        JSON.stringify(post.tags),
        post.readingTimeMinutes,
        String(i * 4 + 1),
        post.isFeatured,
        post.seoTitle,
        post.metaDescription
      ]
    );
  }

  const existingTestCount = await client.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM website_testimonials`
  );
  if (Number(existingTestCount.rows[0]?.cnt || 0) === 0) {
    for (const tm of SEED_TESTIMONIALS) {
      await client.query(
        `INSERT INTO website_testimonials (author_name, author_role, company_name, city, quote, rating, is_published, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7)`,
        [tm.authorName, tm.authorRole, tm.companyName, tm.city, tm.quote, tm.rating, tm.sortOrder]
      );
    }
  }

  const existingFaqCount = await client.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM website_faqs`
  );
  if (Number(existingFaqCount.rows[0]?.cnt || 0) === 0) {
    for (const fq of SEED_FAQS) {
      await client.query(
        `INSERT INTO website_faqs (category, question, answer, is_published, sort_order)
         VALUES ($1, $2, $3, TRUE, $4)`,
        [fq.category, fq.question, fq.answer, fq.sortOrder]
      );
    }
  }

  // Enrich active subscription plans with marketing bullets if empty
  await client.query(`
    UPDATE subscription_plans
    SET marketing_features = CASE
      WHEN jsonb_array_length(marketing_features) > 0 THEN marketing_features
      WHEN code = 'free-trial' THEN '["Full POS & Kitchen KOT access","1 branch & starter table setup","58mm/80mm & A4 GST invoices","CSV menu & customer imports"]'::jsonb
      WHEN code = 'starter' THEN '["Ideal for cafes & single outlets","Unlimited menu items & variants","Incremental station KOTs & KDS","GST slabs & daily email/CSV reports"]'::jsonb
      WHEN code = 'growth' THEN '["Multi-branch restaurant operations","Customer 360 & hold payment ledger","Staff HR profiles & biodata PDFs","Advanced analytics & role access"]'::jsonb
      ELSE '["High-volume outlet & hospitality chains","Custom branch quotas & priority support","Dedicated onboarding migration","Full audit trails & custom controls"]'::jsonb
    END,
    is_popular = CASE WHEN code = 'growth' THEN TRUE ELSE is_popular END
    WHERE is_active = TRUE
  `);
}

let seedPromise: Promise<void> | null = null;

/**
 * Ensures initial Website CMS content is present in Postgres.
 * Safe to invoke on first bootstrap or Super Admin load without overwriting edits.
 */
export async function ensureWebsiteCmsSeeded(client?: PoolClient): Promise<void> {
  if (client) {
    const chk = await client.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM website_settings`);
    if (Number(chk.rows[0]?.cnt || 0) > 0) return;
    await insertWebsiteSeedData(client);
    return;
  }

  if (!seedPromise) {
    seedPromise = withAuthBypassContext(async (txClient) => {
      const chk = await txClient.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM website_settings`);
      if (Number(chk.rows[0]?.cnt || 0) > 0) return;
      await insertWebsiteSeedData(txClient);
    }).finally(() => {
      seedPromise = null;
    });
  }
  await seedPromise;
}

export async function seedWebsiteCms(targetPool: Pool = pool): Promise<void> {
  const client = await targetPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.rls_bypass', 'true', true)`);
    await insertWebsiteSeedData(client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  seedWebsiteCms()
    .then(() => {
      console.log('Website CMS content seeded cleanly.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Website CMS seed failed:', err);
      process.exit(1);
    });
}
