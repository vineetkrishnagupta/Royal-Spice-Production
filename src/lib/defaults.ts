import { FaqItem, PublicPlan, TestimonialItem, WebsitePage, WebsiteSettings } from './types';

export const FALLBACK_SETTINGS: WebsiteSettings = {
  site_name: 'VyaparBite Restaurant POS',
  tagline: 'Fast GST Billing, Kitchen KOT & Table Management Platform',
  description:
    'Complete hospitality management platform built for Indian restaurants, cafes, bakeries, and cloud kitchens.',
  logo_url: null,
  favicon_url: null,
  pos_app_url: process.env.NEXT_PUBLIC_POS_APP_URL || 'http://localhost:5173',
  company_name: 'VyaparBite Hospitality Technologies Pvt. Ltd.',
  primary_email: 'hello@vyaparbite.com',
  support_email: 'support@vyaparbite.com',
  phone: '+91 80000 12345',
  whatsapp_number: '+91 80000 12345',
  address: 'HSR Layout Sector 2, Bengaluru, Karnataka 560102, India',
  gst_number: null,
  copyright_text: 'All rights reserved.',
  announcement_enabled: true,
  announcement_text: 'Built for late-night 6 PM to 3 AM shifts, incremental KOTs & CGST/SGST billing.',
  announcement_link_text: 'Explore Features',
  announcement_link_url: '/features',
  header_bg_color: '#ffffff',
  header_text_color: '#0f172a',
  header_sticky: true,
  header_nav: [
    {
      id: 'nav-products',
      label: 'Product',
      url: '/products',
      isEnabled: true,
      children: [
        { id: 'sub-pos', label: 'POS & Billing Terminal', description: 'Fast dine-in, takeaway & delivery billing', url: '/products' },
        { id: 'sub-features', label: 'All Capabilities', description: 'GST billing, KOT, tables, CRM & reports', url: '/features' },
        { id: 'sub-solutions', label: 'Outlet Solutions', description: 'Restaurants, cafes, bakeries & cloud kitchens', url: '/solutions' }
      ]
    },
    { id: 'nav-pricing', label: 'Pricing', url: '/pricing', isEnabled: true, children: [] },
    {
      id: 'nav-resources',
      label: 'Resources',
      url: '/documentation',
      isEnabled: true,
      children: [
        { id: 'sub-docs', label: 'Documentation', description: 'Setup guides & printer templates', url: '/documentation' },
        { id: 'sub-help', label: 'Help Center', description: 'Operational answers & support', url: '/help-center' },
        { id: 'sub-blog', label: 'Blog & Guides', description: 'Hospitality insights & articles', url: '/blog' },
        { id: 'sub-faq', label: 'FAQ', description: 'Common questions answered clearly', url: '/faq' }
      ]
    },
    { id: 'nav-about', label: 'About', url: '/about', isEnabled: true, children: [] },
    { id: 'nav-contact', label: 'Contact', url: '/contact', isEnabled: true, children: [] }
  ],
  header_ctas: {
    showLogin: true,
    loginLabel: 'Login',
    loginUrl: '/login',
    showPrimary: true,
    primaryLabel: 'Get Started',
    primaryUrl: '/register',
    secondaryDemoLabel: 'Request Demo',
    secondaryDemoUrl: '/request-demo'
  },
  footer_config: {
    showNewsletter: true,
    newsletterTitle: 'Hospitality & Product Updates',
    newsletterDescription: 'Receive practical guides on GST invoicing and kitchen efficiency.',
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
  },
  social_links: [
    { id: 'soc-yt', platform: 'youtube', label: 'YouTube', url: 'https://youtube.com', isEnabled: true },
    { id: 'soc-li', platform: 'linkedin', label: 'LinkedIn', url: 'https://linkedin.com', isEnabled: true },
    { id: 'soc-ig', platform: 'instagram', label: 'Instagram', url: 'https://instagram.com', isEnabled: true }
  ],
  home_sections: {
    hero: {
      eyebrow: 'Built for Indian Restaurants, Cafes, Bakeries & Cloud Kitchens',
      headline: 'Run Your Floor, Kitchen KOTs, and GST Billing from One Fast POS',
      subheadline:
        'Eliminate peak-hour bottlenecks with live floor tables, instant multi-station KOT routing, Indian CGST/SGST & IGST invoicing, and role-safe analytics.',
      primaryCtaLabel: 'Start Free Trial',
      primaryCtaUrl: '/register',
      secondaryCtaLabel: 'Request Live Demo',
      secondaryCtaUrl: '/request-demo',
      highlights: [
        'Works cleanly on desktop, tablet & 58mm/80mm thermal printers',
        'Supports late-night 6 PM to 3 AM business-day cutoff',
        'A4 GST invoices, incremental KOT & customer hold tracking'
      ]
    },
    dashboardPreview: {
      eyebrow: 'Interactive Workspace Preview',
      title: 'Every counter and kitchen screen synchronized in real time',
      subtitle: 'Switch seamlessly between rapid touch ordering, station Kitchen Display tickets, and GST analytics.',
      tabs: [
        {
          id: 'pos',
          label: 'POS Terminal',
          heading: 'Three-column rapid touch ordering with instant variant & add-on control',
          summary: 'Search dishes instantly, attach customer CRM or GSTIN details, lock dining tables automatically, and split Cash/UPI/Card bills.'
        },
        {
          id: 'kds',
          label: 'Kitchen Display & KOT',
          heading: 'Zero missed orders across Main Kitchen, Tandoor, Bakery & Bar stations',
          summary: 'Incremental KOTs route newly added items cleanly with wait-age timers and Kanban stage tracking.'
        },
        {
          id: 'analytics',
          label: 'GST & Owner Reports',
          heading: 'Audit-ready CGST/SGST breakdowns, cashier reconciliation & hold ledgers',
          summary: 'Inspect server-paginated reports across channels, dishes, categories, discounts, and voids.'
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
      subtitle: 'Reduce cashier keystrokes while keeping billing, inventory, and staff permissions airtight.',
      items: [
        { icon: 'receipt', title: 'GST Included, Excluded & Product-Wise Pricing', description: 'Configure 0%, 5%, 12%, 18%, or 28% GST slabs, CGST+SGST or IGST, service, packaging, and delivery charges.' },
        { icon: 'chef-hat', title: 'Incremental KOT & Late-Night Shift Cutoff', description: 'Route dish items to stations and set overnight cutoffs like 6 PM – 3 AM without false midnight resets.' },
        { icon: 'layout-grid', title: 'Smart Table Floor & QR Verification', description: 'Live table status, transfers, merging, encrypted QR verification IDs, and bulk CSV floor imports.' },
        { icon: 'credit-card', title: 'Partial, Split & Hold Payments', description: 'Settle Cash + UPI + Card splits cleanly or release occupied tables on payment hold with customer due ledgers.' },
        { icon: 'users', title: 'Customer 360 CRM & Staff Biodata HR', description: 'Monitor guest history alongside complete staff profiles, 1:1 cropped avatars, and downloadable A4 biodata PDFs.' },
        { icon: 'bar-chart', title: 'Interactive Reports & Audit Trails', description: 'Paginated tables up to 500 rows plus Bar, Line, Donut & Area charts for items, channels, and GST.' }
      ]
    },
    benefits: {
      eyebrow: 'Why Outlets Choose VyaparBite',
      title: 'Measurable speed at the counter, full visibility at closing',
      items: [
        { metric: '2.4x Faster', label: 'Table & Takeaway Billing', detail: 'Keyboard shortcuts (F2/F9/F10) and optimistic drawer interactions cut checkout time during dinner rushes.' },
        { metric: '100% Isolated', label: 'Role-Based Access Control', detail: 'Cashiers, Captains, and Chefs see scoped controls with tamper-logged invoice modifications.' },
        { metric: 'Zero Math Errors', label: 'Server-Verified Totals', detail: 'Line discounts, inclusive/exclusive taxes, charges, and settlements reconcile deterministically.' }
      ]
    },
    howItWorks: {
      eyebrow: 'Simple Onboarding Workflow',
      title: 'Go live from signup to first printed KOT in under 15 minutes',
      steps: [
        { step: '01', title: 'Create Your Outlet Workspace', description: 'Register your restaurant code, branch address, and dining table layout.' },
        { step: '02', title: 'Import Menu, GST & Printers', description: 'Upload dishes, variants, add-ons, and GST mode via CSV or menu builder.' },
        { step: '03', title: 'Issue Staff Accounts & Bill', description: 'Set cashier and chef roles and start taking dine-in, takeaway, and delivery orders.' }
      ]
    },
    screenshots: {
      eyebrow: 'Inside VyaparBite',
      title: 'Crafted interfaces for cashiers, chefs, and owners',
      cards: [
        { tag: 'POS Billing', title: 'Split & Hold Settlement Drawer', description: 'Accept mixed payment modes or put unpaid bills on customer hold.' },
        { tag: 'Thermal & A4 Print', title: 'GST Tax Invoice & Station KOT Slips', description: 'Print 58mm/80mm receipts and structured A4 invoices with logo and GSTIN.' },
        { tag: 'Staff & Activity Timeline', title: 'Activity Trails & Staff Biodata PDFs', description: 'Track every order, KOT, and payment across custom date ranges.' }
      ]
    },
    integrations: {
      eyebrow: 'Hardware & Ecosystem Compatibility',
      title: 'Works seamlessly with your existing counter setup',
      items: [
        { name: '58mm & 80mm Thermal Printers', category: 'ESC/POS Print', description: 'Direct browser print layouts for kitchen and cashier counters.' },
        { name: 'A4 Laser Printers', category: 'GST & HR Docs', description: 'HSN 996331 Tax Invoices and printable staff biodata sheets.' },
        { name: 'UPI QR & Card Terminals', category: 'Payment Reconciliation', description: 'Track UPI UTR references and mixed settlements.' },
        { name: 'Bulk CSV Imports & Exports', category: 'Data Portability', description: 'Import menus, tables, staff, and export CA-ready GST CSVs.' }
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
      title: 'Trusted by busy kitchens across India',
      subtitle: 'See how outlet teams streamline billing and kitchen coordination.'
    },
    pricingHeader: {
      eyebrow: 'Transparent Pricing',
      title: 'Predictable plans tailored to your outlet stage',
      subtitle: 'Start with a guided free trial. No hidden per-bill commissions.'
    },
    faqHeader: {
      eyebrow: 'Frequently Asked Questions',
      title: 'Everything you want to know before getting started',
      subtitle: 'Practical answers on GST setup, overnight timings, hardware, and onboarding.'
    },
    ctaBanner: {
      eyebrow: 'Ready to modernize your outlet?',
      title: 'Start taking faster orders and cleaner GST bills today',
      subtitle: 'Launch your free restaurant trial or book a guided product demonstration.',
      primaryLabel: 'Get Started Free',
      primaryUrl: '/register',
      secondaryLabel: 'Book a Meeting',
      secondaryUrl: '/book-meeting'
    }
  },
  default_seo: {
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
    defaultTitle: 'VyaparBite Restaurant POS — Fast GST Billing, KOT & Table Management',
    defaultDescription:
      'Complete restaurant POS platform for Indian restaurants, cafes, bakeries, and cloud kitchens.',
    defaultOgImage: '',
    twitterHandle: '@vyaparbite',
    robotsIndex: true
  }
};

export const FALLBACK_PLANS: PublicPlan[] = [
  {
    id: 'fallback-trial',
    name: 'Starter Trial',
    code: 'trial',
    description: 'Try VyaparBite POS risk-free across counter and kitchen screens.',
    tagline: 'Best for evaluation and single-counter testing',
    ctaLabel: 'Start Free Trial',
    isPopular: false,
    marketingFeatures: [
      'Full POS Billing Terminal (Dine-In, Takeaway, Delivery)',
      'Kitchen Display (KDS) & Incremental KOT',
      '58mm, 80mm & A4 GST Tax Invoices',
      'Up to 5 staff accounts'
    ],
    priceInr: 0,
    billingCycle: 'monthly',
    durationDays: 14,
    trialDays: 14,
    limits: { users: 5, branches: 1, tables: 15, monthlyOrders: 500 },
    isDefaultTrial: true
  },
  {
    id: 'fallback-growth',
    name: 'Growth Restaurant',
    code: 'growth',
    description: 'Designed for busy dine-in restaurants, cafes, and bakeries.',
    tagline: 'Most popular for full-service outlets',
    ctaLabel: 'Get Started',
    isPopular: true,
    marketingFeatures: [
      'Multi-Station KOT & Overnight Shift Cutoff',
      'Split, Partial & Customer Hold Payments',
      'Complete CRM, Staff Biodata & CSV Exports',
      'Priority WhatsApp & Email Support'
    ],
    priceInr: 1499,
    billingCycle: 'monthly',
    durationDays: 30,
    trialDays: 14,
    limits: { users: 20, branches: 3, tables: 60, monthlyOrders: 10000 },
    isDefaultTrial: false
  }
];

export const FALLBACK_TESTIMONIALS: TestimonialItem[] = [
  {
    id: 't1',
    author_name: 'Arjun Deshmukh',
    author_role: 'Founder',
    company_name: 'Spice Garden Kitchen',
    city: 'Pune',
    quote:
      'Switching to VyaparBite cut our Friday night queue time in half. Incremental KOTs stop chefs from re-preparing existing table items.',
    rating: 5,
    avatar_url: null
  },
  {
    id: 't2',
    author_name: 'Meera Nair',
    author_role: 'Operations Director',
    company_name: 'Malabar Coastal Curry',
    city: 'Kochi',
    quote:
      'Our outlets stay open past 2 AM on weekends. Business-day cutoff keeps KOT #1 aligned cleanly with every shift.',
    rating: 5,
    avatar_url: null
  },
  {
    id: 't3',
    author_name: 'Rohan Malhotra',
    author_role: 'Co-Founder',
    company_name: 'Chai & Crumb Bakery',
    city: 'Gurugram',
    quote:
      'Tax-inclusive bakery items and dine-in GST courses calculate side by side with zero manual adjustments.',
    rating: 5,
    avatar_url: null
  }
];

export const FALLBACK_FAQS: FaqItem[] = [
  {
    id: 'f1',
    category: 'GST & Billing',
    question: 'Does VyaparBite support both tax-inclusive and tax-exclusive menu pricing?',
    answer:
      'Yes. Choose Global GST Included, Global GST Excluded, or Product-Wise Mode in outlet settings with CGST+SGST and IGST support.'
  },
  {
    id: 'f2',
    category: 'KOT & Late-Night Timing',
    question: 'How does the daily KOT and Order serial reset work for restaurants open until 3 AM?',
    answer:
      'Configure your Restaurant Business Day Cutoff Time (for example 04:00 AM) so a 6 PM to 3 AM shift remains one continuous day without resetting at midnight.'
  },
  {
    id: 'f3',
    category: 'Hardware & Printers',
    question: 'Do I need proprietary hardware to run VyaparBite?',
    answer:
      'No. VyaparBite runs in modern desktop and tablet browsers and prints cleanly on standard 58mm/80mm thermal printers and A4 laser printers.'
  }
];

interface FallbackPageSpec {
  title: string;
  eyebrow: string;
  subtitle: string;
  pageType: 'core' | 'legal' | 'custom';
  contentHtml?: string;
  sections?: Array<{ id: string; tag: string; heading: string; body: string }>;
}

export function makeFallbackPage(slug: string): WebsitePage {
  const pageSpecs: Record<string, FallbackPageSpec> = {
    about: {
      title: 'About VyaparBite Hospitality Technologies',
      eyebrow: 'Our Story & Mission',
      subtitle: 'Built alongside Indian restaurateurs, captains, and chefs to eliminate billing friction.',
      pageType: 'core',
      contentHtml:
        '<h2>Built for High-Speed Indian Dining</h2><p>VyaparBite streamlines table turnover, kitchen ticket coordination, Indian CGST/SGST compliance, and multi-outlet visibility in a clean, dependable workspace.</p><ul><li>Designed for laptops, touchscreen counters, and tablets.</li><li>Instant 58mm/80mm thermal receipts and formal A4 GST invoices.</li><li>Overnight shift cutoff support for cafes, lounges, and cloud kitchens.</li></ul>',
      sections: [
        { id: 'ab-1', tag: 'Speed', heading: 'Peak-Hour Reliability', body: 'Keyboard shortcuts and touch-first ordering keep billing queues moving even during weekend surges.' },
        { id: 'ab-2', tag: 'Compliance', heading: 'Accurate GST Math', body: 'Supports GST-included, GST-excluded, and product-wise tax slabs with deterministic server totals.' },
        { id: 'ab-3', tag: 'Control', heading: 'Clear Audit Trails', body: 'Track every KOT ticket, reprint, hold order settlement, and staff shift action with IST timestamps.' }
      ]
    },
    features: {
      title: 'Platform Capabilities & Modules',
      eyebrow: 'Product Capabilities',
      subtitle: 'Billing, KOT routing, GST compliance, floor management, CRM, staff HR, and deep analytics.',
      pageType: 'core',
      contentHtml:
        '<h2>Unified Operations Across Counter & Kitchen</h2><p>Configure menu variants, add-ons, station printers, and custom floor tables without complex hardware lock-in.</p>',
      sections: [
        { id: 'ft-1', tag: 'Billing', heading: '3 Tax Modes + Split & Hold Pay', body: 'Mix Cash, UPI, and Card settlements or hold customer dues cleanly with automatic ledger updates.' },
        { id: 'ft-2', tag: 'Kitchen', heading: 'Incremental KOT & Business-Day Cutoff', body: 'Route newly added items to kitchen stations while preserving daily KOT #1 resets across 6 PM – 3 AM shifts.' },
        { id: 'ft-3', tag: 'Analytics', heading: 'Interactive Charts & 500-Row Tables', body: 'Explore category sales, payment channels, discount impact, and cashier performance with CSV exports.' }
      ]
    },
    products: {
      title: 'VyaparBite Product Suite',
      eyebrow: 'Modular Suite',
      subtitle: 'Billing Terminal, Kitchen Display System, Customer CRM, and Multi-Branch Owner Console.',
      pageType: 'core',
      contentHtml:
        '<h2>One Platform for Every Hospitality Screen</h2><p>Run front-of-house billing, live kitchen prep boards, customer relationships, and staff management together.</p>',
      sections: [
        { id: 'pr-1', tag: 'Counter', heading: 'Rapid POS Terminal', body: 'Three-column category, menu, and cart workflow with F2/F9/F10 shortcuts and customer quick-add.' },
        { id: 'pr-2', tag: 'Kitchen', heading: 'Station Display & Print', body: 'Monitor item prep age in real time via grid cards or stage boards with instant station routing.' },
        { id: 'pr-3', tag: 'Management', heading: 'Customer 360 & Staff HR', body: 'Track repeat dishes, settle open holds, and print formal A4 employee biodata PDFs.' }
      ]
    },
    solutions: {
      title: 'Solutions by Outlet Type',
      eyebrow: 'Hospitality Verticals',
      subtitle: 'Tailored workflows for Fine Dining, QSR Counters, Cafes & Bakeries, and Cloud Kitchens.',
      pageType: 'core',
      contentHtml:
        '<h2>Adaptable Workflows for Every Format</h2><p>Turn table floors, incremental course firing, takeaway queues, and packaging charges on or off per outlet.</p>',
      sections: [
        { id: 'so-1', tag: 'Fine Dining', heading: 'Table Map & Hold Settlement', body: 'Transfer orders across floor sections, fire incremental KOTs, and print structured A4 GST bills.' },
        { id: 'so-2', tag: 'QSR & Cafes', heading: 'Rapid Takeaway Counters', body: 'Bill with zero extra clicks, print 58mm/80mm order tokens, and settle UPI payments swiftly.' },
        { id: 'so-3', tag: 'Cloud Kitchens', heading: 'Delivery Charges & Packaging', body: 'Track delivery channel totals, packaging fee GST rules, and station prep load.' }
      ]
    },
    pricing: {
      title: 'Transparent Plans for Every Stage',
      eyebrow: 'Pricing & Plans',
      subtitle: 'Simple subscriptions with generous limits and guided free trials.',
      pageType: 'core'
    },
    contact: {
      title: 'Contact Sales & Onboarding',
      eyebrow: 'Talk With Our Team',
      subtitle: 'Questions about multi-branch rollouts, GST migrations, or thermal printers? Message us anytime.',
      pageType: 'core',
      contentHtml:
        '<h2>Direct Hospitality Onboarding Support</h2><p>Share your restaurant count, menu size, and printer hardware requirements. Our team responds promptly during Indian business hours.</p>'
    },
    faq: {
      title: 'Frequently Asked Questions',
      eyebrow: 'Knowledge Base',
      subtitle: 'Detailed answers about GST modes, overnight business-day cutoffs, hardware, and permissions.',
      pageType: 'core'
    },
    documentation: {
      title: 'Documentation & Setup Guides',
      eyebrow: 'Product Documentation',
      subtitle: 'Step-by-step guides for onboarding outlets, configuring tax modes, and printer layouts.',
      pageType: 'core',
      contentHtml:
        '<h2>Outlet Configuration Checklists</h2><p>Follow these structured setup modules to prepare your restaurant profile, tax preferences, menu imports, and print formats before peak service.</p><ul><li><strong>Step 1:</strong> Configure restaurant legal name, GSTIN, FSSAI, and invoice prefixes under Settings.</li><li><strong>Step 2:</strong> Choose Global GST Included, Excluded, or Product-Wise Mode in billing settings.</li><li><strong>Step 3:</strong> Upload dishes, categories, tables, and staff roles cleanly using CSV templates.</li></ul>',
      sections: [
        { id: 'doc-1', tag: 'GST & Billing', heading: 'Tax Modes & Charges', body: 'Configure 0%–28% GST slabs, CGST+SGST or IGST output, packaging fees, delivery charges, and service charge rules.' },
        { id: 'doc-2', tag: 'Printing', heading: '58mm, 80mm & A4 Templates', body: 'Preview customer tax invoices, thermal kitchen slips, and reprint watermarks across standard printers.' },
        { id: 'doc-3', tag: 'KOT Cutoffs', heading: 'Overnight Business Day Timing', body: 'Set opening, closing, and daily reset cutoff (e.g. 04:00 AM) so late-night orders stay unified.' }
      ]
    },
    'help-center': {
      title: 'Help Center & Operations Handbook',
      eyebrow: 'Self-Service Resources',
      subtitle: 'Quick playbooks for cashiers, captains, kitchen teams, and outlet owners.',
      pageType: 'core',
      contentHtml:
        '<h2>Daily Front-of-House & Kitchen Playbooks</h2><p>Browse verified procedures for taking table orders, dispatching station KOTs, handling partial or hold bills, and reconciling cash drawer shifts.</p><ul><li><strong>Taking & Modifying Orders:</strong> Click any dish to pick variants or add-ons before adding to cart, or adjust quantities inline inside the order summary.</li><li><strong>Sending Incremental KOTs:</strong> Adding more items to an occupied table sends only newly added quantities to the kitchen while keeping existing table status intact.</li><li><strong>Settling Hold Orders:</strong> Open the Customer 360 profile or Orders & Billing list to clear pending hold bills via Cash, UPI, or Card.</li></ul>',
      sections: [
        { id: 'hc-1', tag: 'POS Counter', heading: 'Keyboard Shortcuts & Speed', body: 'Use F2 to jump straight to dish search, F9 to fire KOTs, and F10 to open Bill & Pay checkout on desktop terminals.' },
        { id: 'hc-2', tag: 'Tables & QR', heading: 'Table Transfers & Hold Releases', body: 'Move guests between tables seamlessly or choose whether putting a bill on hold releases the table for new diners.' },
        { id: 'hc-3', tag: 'Team Access', heading: 'Role Permissions & Password Resets', body: 'Issue cashier, captain, or chef credentials with auto-generated temporary passwords and clean activity logs.' }
      ]
    },
    support: {
      title: 'Technical & Priority Outlet Support',
      eyebrow: 'Customer Care',
      subtitle: 'Need live assistance with printer setup, menu imports, or account access? Reach our team.',
      pageType: 'core',
      contentHtml:
        '<h2>Priority Help for Active Counters</h2><p>Include your restaurant code and device browser details so our engineers can assist quickly with thermal print formatting or role configuration.</p>'
    },
    'request-demo': {
      title: 'Request a Guided Live Product Demo',
      eyebrow: 'Personalized Walkthrough',
      subtitle: 'Experience rapid billing, incremental KOTs, hold settlements, and GST reports tailored to your menu.',
      pageType: 'core',
      contentHtml:
        '<h2>See VyaparBite Tailored to Your Menu</h2><p>In a focused 20-minute walkthrough, we configure sample dishes, test thermal/A4 invoice printing, and show multi-branch reporting live.</p>'
    },
    'book-meeting': {
      title: 'Book a Strategy & Rollout Meeting',
      eyebrow: 'Schedule a Call',
      subtitle: 'Reserve a 1-on-1 slot with our hospitality deployment specialists.',
      pageType: 'core',
      contentHtml:
        '<h2>Plan Your Multi-Outlet Launch</h2><p>Pick a date and Indian business-hour slot to discuss menu CSV migration, kitchen station setup, and custom rollout timelines.</p>'
    }
  };

  const spec = pageSpecs[slug];
  const isLegal = slug.includes('policy') || slug.includes('terms') || slug.includes('disclaimer');
  const title =
    spec?.title ||
    slug
      .split('-')
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join(' ');
  const subtitle =
    spec?.subtitle ||
    (isLegal
      ? `Standard transparency policy and customer obligations governing the use of VyaparBite services.`
      : `Comprehensive information and configuration guide for ${title}.`);

  const contentHtml =
    spec?.contentHtml ||
    (isLegal
      ? `<h2>Overview & Scope</h2><p>This ${title} applies to all hospitality businesses, restaurant operators, and visitors using VyaparBite websites and point-of-sale services.</p><h2>Updates & Contact</h2><p>Revisions are published directly on this page with effective dates. Reach our compliance desk via the <a href="/contact">Contact page</a> for questions.</p>`
      : `<p>${subtitle}</p>`);

  return {
    id: `fallback-${slug}`,
    slug,
    title,
    page_type: spec?.pageType || (isLegal ? 'legal' : 'custom'),
    summary: subtitle,
    content_html: contentHtml,
    hero_eyebrow: spec?.eyebrow || (isLegal ? 'Legal & Compliance' : 'Overview'),
    hero_subtitle: subtitle,
    hero_image_url: null,
    sections_json: spec?.sections || [],
    is_published: true,
    sort_order: 10,
    seo_title: title,
    meta_description: subtitle,
    meta_keywords: 'restaurant pos, gst billing, kot software, vyaparbite',
    canonical_url: null,
    og_title: title,
    og_description: subtitle,
    og_image_url: null,
    twitter_title: title,
    twitter_description: subtitle,
    twitter_image_url: null,
    robots_index: true,
    robots_follow: true,
    schema_json: null
  };
}
