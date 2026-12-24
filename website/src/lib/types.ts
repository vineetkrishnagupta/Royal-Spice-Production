export interface NavChildItem {
  id: string;
  label: string;
  description?: string;
  url: string;
  openInNewTab?: boolean;
}

export interface HeaderNavItem {
  id: string;
  label: string;
  url: string;
  openInNewTab?: boolean;
  isEnabled?: boolean;
  sortOrder?: number;
  children?: NavChildItem[];
}

export interface HeaderCtas {
  showLogin?: boolean;
  loginLabel?: string;
  loginUrl?: string;
  showPrimary?: boolean;
  primaryLabel?: string;
  primaryUrl?: string;
  secondaryDemoLabel?: string;
  secondaryDemoUrl?: string;
}

export interface FooterLinkItem {
  id: string;
  label: string;
  url: string;
}

export interface FooterColumn {
  id: string;
  title: string;
  links: FooterLinkItem[];
}

export interface FooterConfig {
  showNewsletter?: boolean;
  newsletterTitle?: string;
  newsletterDescription?: string;
  columns: FooterColumn[];
}

export interface SocialLinkItem {
  id: string;
  platform: string;
  label: string;
  url: string;
  isEnabled?: boolean;
}

export interface WebsiteSettings {
  site_name: string;
  tagline: string;
  description: string;
  logo_url: string | null;
  favicon_url: string | null;
  pos_app_url: string;
  company_name: string;
  primary_email: string;
  support_email: string;
  phone: string;
  whatsapp_number: string | null;
  address: string;
  gst_number: string | null;
  copyright_text: string;
  announcement_enabled: boolean;
  announcement_text: string;
  announcement_link_text: string | null;
  announcement_link_url: string | null;
  header_bg_color: string;
  header_text_color: string;
  header_sticky: boolean;
  header_nav: HeaderNavItem[];
  header_ctas: HeaderCtas;
  footer_config: FooterConfig;
  social_links: SocialLinkItem[];
  home_sections: Record<string, any>;
  default_seo: {
    siteUrl?: string;
    defaultTitle?: string;
    defaultDescription?: string;
    defaultOgImage?: string;
    twitterHandle?: string;
    robotsIndex?: boolean;
  };
}

export interface PageSectionBlock {
  id?: string;
  tag?: string;
  heading: string;
  body: string;
}

export interface WebsitePage {
  id: string;
  slug: string;
  title: string;
  page_type: 'core' | 'legal' | 'custom';
  summary: string | null;
  content_html: string;
  hero_eyebrow: string | null;
  hero_subtitle: string | null;
  hero_image_url: string | null;
  sections_json: PageSectionBlock[] | null;
  is_published: boolean;
  sort_order: number;
  seo_title: string | null;
  meta_description: string | null;
  meta_keywords: string | null;
  canonical_url: string | null;
  og_title: string | null;
  og_description: string | null;
  og_image_url: string | null;
  twitter_title: string | null;
  twitter_description: string | null;
  twitter_image_url: string | null;
  robots_index: boolean;
  robots_follow: boolean;
  schema_json: Record<string, unknown> | null;
  updated_at?: string;
}

export interface PublicPlan {
  id: string;
  name: string;
  code: string;
  description: string | null;
  tagline: string | null;
  ctaLabel: string;
  isPopular: boolean;
  marketingFeatures: string[];
  priceInr: number;
  billingCycle: string;
  durationDays: number;
  trialDays: number;
  limits: {
    users: number;
    branches: number;
    tables: number;
    monthlyOrders: number;
  };
  isDefaultTrial: boolean;
}

export interface TestimonialItem {
  id: string;
  author_name: string;
  author_role: string;
  company_name: string;
  city: string | null;
  quote: string;
  rating: number;
  avatar_url: string | null;
}

export interface FaqItem {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export interface BlogCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  post_count?: number;
}

export interface BlogTag {
  id: string;
  name: string;
  slug: string;
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content_html?: string;
  featured_image_url: string | null;
  featured_image_alt: string | null;
  author_name: string;
  author_role: string | null;
  author_avatar_url?: string | null;
  tags: string[];
  reading_time_minutes: number;
  published_at: string | null;
  is_featured: boolean;
  category_name: string | null;
  category_slug: string | null;
  seo_title?: string | null;
  meta_description?: string | null;
  meta_keywords?: string | null;
  canonical_url?: string | null;
  og_title?: string | null;
  og_description?: string | null;
  og_image_url?: string | null;
  twitter_title?: string | null;
  twitter_description?: string | null;
  twitter_image_url?: string | null;
  robots_index?: boolean;
  schema_json?: Record<string, unknown> | null;
}
