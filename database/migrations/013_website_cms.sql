-- Migration 013: Dynamic Public Product Website CMS, Header/Footer, Pages, SEO, Blog, Leads, Testimonials, FAQs & Media Library

ALTER TABLE subscription_plans
  ADD COLUMN IF NOT EXISTS tagline VARCHAR(160),
  ADD COLUMN IF NOT EXISTS cta_label VARCHAR(60) NOT NULL DEFAULT 'Get Started',
  ADD COLUMN IF NOT EXISTS is_popular BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS marketing_features JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 1. Singleton Website Settings (Global Identity, Contact, Header, Footer, Homepage Sections, Default SEO)
CREATE TABLE IF NOT EXISTS website_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  site_name VARCHAR(150) NOT NULL DEFAULT 'VyaparBite Restaurant POS',
  tagline VARCHAR(220) NOT NULL DEFAULT 'Complete Restaurant Billing, Kitchen KOT & Table Management Platform',
  description TEXT NOT NULL DEFAULT 'Manage dine-in tables, takeaway and delivery orders, kitchen display tickets, multi-slab Indian GST billing, and analytics from one unified cloud POS.',
  logo_url TEXT,
  favicon_url TEXT,
  pos_app_url TEXT NOT NULL DEFAULT 'http://localhost:5173',
  company_name VARCHAR(180) NOT NULL DEFAULT 'VyaparBite Hospitality Technologies Pvt. Ltd.',
  primary_email VARCHAR(160) NOT NULL DEFAULT 'hello@vyaparbite.in',
  support_email VARCHAR(160) NOT NULL DEFAULT 'support@vyaparbite.in',
  phone VARCHAR(40) NOT NULL DEFAULT '+91 98765 43210',
  whatsapp_number VARCHAR(40) NOT NULL DEFAULT '+91 98765 43210',
  address TEXT NOT NULL DEFAULT '24, MG Road, Indiranagar, Bengaluru, Karnataka 560038, India',
  gst_number VARCHAR(30) DEFAULT '29AABCV1234D1Z5',
  copyright_text VARCHAR(240) NOT NULL DEFAULT '© 2026 VyaparBite Hospitality Technologies Pvt. Ltd. All rights reserved.',
  announcement_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  announcement_text VARCHAR(260) NOT NULL DEFAULT 'New: Late-night 6 PM to 3 AM business-day KOT resets, GST thermal receipts & Customer 360 now live.',
  announcement_link_text VARCHAR(60) DEFAULT 'Explore Features',
  announcement_link_url VARCHAR(200) DEFAULT '/features',
  header_bg_color VARCHAR(30) NOT NULL DEFAULT '#ffffff',
  header_text_color VARCHAR(30) NOT NULL DEFAULT '#0f172a',
  header_sticky BOOLEAN NOT NULL DEFAULT TRUE,
  header_nav JSONB NOT NULL DEFAULT '[]'::jsonb,
  header_ctas JSONB NOT NULL DEFAULT '{}'::jsonb,
  footer_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  social_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  home_sections JSONB NOT NULL DEFAULT '{}'::jsonb,
  default_seo JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_website_settings_updated_at ON website_settings;
CREATE TRIGGER trg_website_settings_updated_at
  BEFORE UPDATE ON website_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. Dynamic Pages, Core Pages & Legal Pages (with full SEO & custom Schema JSON-LD)
CREATE TABLE IF NOT EXISTS website_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(140) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  page_type VARCHAR(30) NOT NULL DEFAULT 'custom' CHECK (page_type IN ('core', 'legal', 'custom')),
  summary TEXT,
  content_html TEXT NOT NULL DEFAULT '',
  hero_eyebrow VARCHAR(120),
  hero_subtitle TEXT,
  hero_image_url TEXT,
  sections_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  seo_title VARCHAR(180),
  meta_description TEXT,
  meta_keywords TEXT,
  canonical_url TEXT,
  og_title VARCHAR(180),
  og_description TEXT,
  og_image_url TEXT,
  twitter_title VARCHAR(180),
  twitter_description TEXT,
  twitter_image_url TEXT,
  robots_index BOOLEAN NOT NULL DEFAULT TRUE,
  robots_follow BOOLEAN NOT NULL DEFAULT TRUE,
  schema_json JSONB,
  updated_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_website_pages_type_pub ON website_pages (page_type, is_published, sort_order);
DROP TRIGGER IF EXISTS trg_website_pages_updated_at ON website_pages;
CREATE TRIGGER trg_website_pages_updated_at
  BEFORE UPDATE ON website_pages
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. Blog Categories & Tags
CREATE TABLE IF NOT EXISTS website_blog_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  description TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_website_blog_categories_updated_at ON website_blog_categories;
CREATE TRIGGER trg_website_blog_categories_updated_at
  BEFORE UPDATE ON website_blog_categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS website_blog_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(80) NOT NULL,
  slug VARCHAR(100) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Blog Posts (Published / Draft / Scheduled + Full SEO + JSON-LD)
CREATE TABLE IF NOT EXISTS website_blog_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID REFERENCES website_blog_categories(id) ON DELETE SET NULL,
  slug VARCHAR(160) NOT NULL UNIQUE,
  title VARCHAR(200) NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  content_html TEXT NOT NULL DEFAULT '',
  featured_image_url TEXT,
  featured_image_alt VARCHAR(220),
  author_name VARCHAR(120) NOT NULL DEFAULT 'VyaparBite Editorial Team',
  author_role VARCHAR(120) DEFAULT 'Product & Hospitality Insights',
  author_avatar_url TEXT,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  reading_time_minutes INT NOT NULL DEFAULT 4 CHECK (reading_time_minutes > 0),
  status VARCHAR(20) NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'scheduled', 'published')),
  published_at TIMESTAMPTZ,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  seo_title VARCHAR(180),
  meta_description TEXT,
  meta_keywords TEXT,
  canonical_url TEXT,
  og_title VARCHAR(180),
  og_description TEXT,
  og_image_url TEXT,
  twitter_title VARCHAR(180),
  twitter_description TEXT,
  twitter_image_url TEXT,
  robots_index BOOLEAN NOT NULL DEFAULT TRUE,
  schema_json JSONB,
  updated_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_website_blog_status_pub ON website_blog_posts (status, published_at DESC);
DROP TRIGGER IF EXISTS trg_website_blog_posts_updated_at ON website_blog_posts;
CREATE TRIGGER trg_website_blog_posts_updated_at
  BEFORE UPDATE ON website_blog_posts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. Testimonials
CREATE TABLE IF NOT EXISTS website_testimonials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_name VARCHAR(120) NOT NULL,
  author_role VARCHAR(120) NOT NULL,
  company_name VARCHAR(150) NOT NULL,
  city VARCHAR(100),
  quote TEXT NOT NULL,
  rating INT NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
  avatar_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_website_testimonials_updated_at ON website_testimonials;
CREATE TRIGGER trg_website_testimonials_updated_at
  BEFORE UPDATE ON website_testimonials
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. FAQs
CREATE TABLE IF NOT EXISTS website_faqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category VARCHAR(80) NOT NULL DEFAULT 'General',
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_website_faqs_updated_at ON website_faqs;
CREATE TRIGGER trg_website_faqs_updated_at
  BEFORE UPDATE ON website_faqs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 7. Inquiries, Contact Submissions, Demo Requests & Meeting Bookings
CREATE TABLE IF NOT EXISTS website_inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_type VARCHAR(30) NOT NULL CHECK (inquiry_type IN ('contact', 'demo', 'meeting', 'support')),
  name VARCHAR(140) NOT NULL,
  email VARCHAR(160) NOT NULL,
  phone VARCHAR(40),
  restaurant_name VARCHAR(160),
  city VARCHAR(100),
  subject VARCHAR(200),
  message TEXT NOT NULL DEFAULT '',
  preferred_date VARCHAR(40),
  preferred_time VARCHAR(40),
  team_size VARCHAR(40),
  source_page VARCHAR(120),
  status VARCHAR(25) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_review', 'scheduled', 'resolved', 'archived')),
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_website_inquiries_status ON website_inquiries (inquiry_type, status, created_at DESC);
DROP TRIGGER IF EXISTS trg_website_inquiries_updated_at ON website_inquiries;
CREATE TRIGGER trg_website_inquiries_updated_at
  BEFORE UPDATE ON website_inquiries
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 8. Newsletter Subscribers
CREATE TABLE IF NOT EXISTS website_newsletter_subscribers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(160) NOT NULL UNIQUE,
  name VARCHAR(140),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'unsubscribed')),
  source VARCHAR(100) DEFAULT 'website',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_website_newsletter_updated_at ON website_newsletter_subscribers;
CREATE TRIGGER trg_website_newsletter_updated_at
  BEFORE UPDATE ON website_newsletter_subscribers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 9. Website Media Library
CREATE TABLE IF NOT EXISTS website_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(180) NOT NULL,
  alt_text VARCHAR(240) NOT NULL DEFAULT '',
  folder VARCHAR(60) NOT NULL DEFAULT 'general',
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INT NOT NULL,
  storage_provider VARCHAR(30) NOT NULL CHECK (storage_provider IN ('local', 'supabase')),
  storage_bucket VARCHAR(120),
  storage_path TEXT NOT NULL,
  public_url TEXT NOT NULL,
  uploaded_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_website_media_updated_at ON website_media;
CREATE TRIGGER trg_website_media_updated_at
  BEFORE UPDATE ON website_media
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Row Level Security: public read on published CMS content, Super Admin write/read on all CMS + Leads
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'website_settings',
    'website_pages',
    'website_blog_categories',
    'website_blog_tags',
    'website_blog_posts',
    'website_testimonials',
    'website_faqs',
    'website_media'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS website_cms_read_policy ON %I', tbl);
    EXECUTE format('CREATE POLICY website_cms_read_policy ON %I FOR SELECT USING (TRUE)', tbl);
    EXECUTE format('DROP POLICY IF EXISTS website_cms_write_policy ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY website_cms_write_policy ON %I FOR ALL USING (app_is_super_admin() OR app_is_rls_bypass()) WITH CHECK (app_is_super_admin() OR app_is_rls_bypass())',
      tbl
    );
  END LOOP;
END $$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['website_inquiries', 'website_newsletter_subscribers']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS website_leads_policy ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY website_leads_policy ON %I USING (app_is_super_admin() OR app_is_rls_bypass()) WITH CHECK (app_is_super_admin() OR app_is_rls_bypass())',
      tbl
    );
  END LOOP;
END $$;
