-- Rebrand default platform & website CMS brand strings to RestoKit Pos

UPDATE platform_settings
SET value = jsonb_set(value, '{name}', '"RestoKit Pos"'::jsonb, true),
    updated_at = NOW()
WHERE key = 'platform_branding'
  AND (
    value->>'name' IS NULL
    OR value->>'name' ILIKE '%VyaparBite%'
  );

UPDATE website_settings
SET site_name = CASE WHEN site_name ILIKE '%VyaparBite%' THEN 'RestoKit Pos' ELSE site_name END,
    company_name = CASE WHEN company_name ILIKE '%VyaparBite%' THEN 'RestoKit Pos Technologies Pvt. Ltd.' ELSE company_name END,
    primary_email = REPLACE(primary_email, 'vyaparbite', 'restokitpos'),
    support_email = REPLACE(support_email, 'vyaparbite', 'restokitpos'),
    copyright_text = REPLACE(REPLACE(copyright_text, 'VyaparBite Hospitality Technologies Pvt. Ltd.', 'RestoKit Pos Technologies Pvt. Ltd.'), 'VyaparBite', 'RestoKit Pos'),
    social_links = REPLACE(social_links::text, 'vyaparbite', 'restokitpos')::jsonb,
    home_sections = REPLACE(REPLACE(REPLACE(home_sections::text, 'VyaparBite Restaurant POS', 'RestoKit Pos'), 'VyaparBite POS', 'RestoKit Pos'), 'VyaparBite', 'RestoKit Pos')::jsonb,
    default_seo = REPLACE(REPLACE(REPLACE(default_seo::text, 'VyaparBite Restaurant POS', 'RestoKit Pos'), 'VyaparBite', 'RestoKit Pos'), '@vyaparbite', '@restokitpos')::jsonb,
    updated_at = NOW();

UPDATE website_pages
SET title = REPLACE(REPLACE(title, 'VyaparBite Hospitality Technologies', 'RestoKit Pos'), 'VyaparBite', 'RestoKit Pos'),
    summary = REPLACE(REPLACE(summary, 'VyaparBite Restaurant POS', 'RestoKit Pos'), 'VyaparBite', 'RestoKit Pos'),
    content_html = REPLACE(REPLACE(content_html, 'VyaparBite Restaurant POS', 'RestoKit Pos'), 'VyaparBite', 'RestoKit Pos'),
    seo_title = REPLACE(REPLACE(seo_title, 'VyaparBite Restaurant POS', 'RestoKit Pos'), 'VyaparBite', 'RestoKit Pos'),
    meta_description = REPLACE(meta_description, 'VyaparBite', 'RestoKit Pos'),
    meta_keywords = REPLACE(COALESCE(meta_keywords, ''), 'vyaparbite', 'restokit pos'),
    sections_json = REPLACE(sections_json::text, 'VyaparBite', 'RestoKit Pos')::jsonb,
    updated_at = NOW()
WHERE title ILIKE '%VyaparBite%'
   OR summary ILIKE '%VyaparBite%'
   OR content_html ILIKE '%VyaparBite%'
   OR seo_title ILIKE '%VyaparBite%'
   OR meta_description ILIKE '%VyaparBite%'
   OR meta_keywords ILIKE '%vyaparbite%'
   OR sections_json::text ILIKE '%VyaparBite%';

UPDATE website_blog_posts
SET author_name = REPLACE(author_name, 'VyaparBite', 'RestoKit Pos'),
    title = REPLACE(title, 'VyaparBite', 'RestoKit Pos'),
    excerpt = REPLACE(excerpt, 'VyaparBite', 'RestoKit Pos'),
    content_html = REPLACE(content_html, 'VyaparBite', 'RestoKit Pos'),
    updated_at = NOW()
WHERE author_name ILIKE '%VyaparBite%'
   OR title ILIKE '%VyaparBite%'
   OR excerpt ILIKE '%VyaparBite%'
   OR content_html ILIKE '%VyaparBite%';

UPDATE website_testimonials
SET quote = REPLACE(quote, 'VyaparBite', 'RestoKit Pos')
WHERE quote ILIKE '%VyaparBite%';

UPDATE website_faqs
SET question = REPLACE(question, 'VyaparBite', 'RestoKit Pos'),
    answer = REPLACE(answer, 'VyaparBite', 'RestoKit Pos')
WHERE question ILIKE '%VyaparBite%'
   OR answer ILIKE '%VyaparBite%';

ALTER TABLE website_settings
  ALTER COLUMN site_name SET DEFAULT 'RestoKit Pos',
  ALTER COLUMN company_name SET DEFAULT 'RestoKit Pos Technologies Pvt. Ltd.',
  ALTER COLUMN primary_email SET DEFAULT 'hello@restokitpos.in',
  ALTER COLUMN support_email SET DEFAULT 'support@restokitpos.in',
  ALTER COLUMN copyright_text SET DEFAULT '© 2026 RestoKit Pos Technologies Pvt. Ltd. All rights reserved.';

ALTER TABLE website_blog_posts
  ALTER COLUMN author_name SET DEFAULT 'RestoKit Pos Editorial Team';
