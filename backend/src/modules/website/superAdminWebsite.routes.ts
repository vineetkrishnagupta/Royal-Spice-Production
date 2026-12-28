import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { withSuperAdminContext } from '../../db/pool.js';
import { ensureWebsiteCmsSeeded } from '../../db/seedWebsiteCms.js';
import { authenticate, requireSuperAdmin } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { writeAuditLog } from '../../utils/audit.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';
import { parseAndValidateSchemaJson, sanitizeHtmlContent } from '../../utils/htmlSanitizer.js';
import { parsePagination } from '../../utils/pagination.js';
import { storeWebsiteMediaFile, triggerWebsiteRevalidation } from './website.storage.js';

export const superAdminWebsiteRouter = Router();
const upload = multer({ storage: multer.memoryStorage() });

superAdminWebsiteRouter.use(authenticate, requireSuperAdmin);

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function estimateReadingMinutes(html: string): number {
  const plain = html.replace(/<[^>]+>/g, ' ').trim();
  const words = plain ? plain.split(/\s+/).length : 0;
  return Math.max(1, Math.min(60, Math.ceil(words / 180)));
}

superAdminWebsiteRouter.get('/overview', async (_req, res, next) => {
  try {
    await ensureWebsiteCmsSeeded();
    const data = await withSuperAdminContext(async (client) => {
      const [statsRes, recentInqRes, recentPostsRes] = await Promise.all([
        client.query<{
          published_pages: number;
          legal_pages: number;
          published_posts: number;
          draft_posts: number;
          open_inquiries: number;
          total_inquiries: number;
          active_subscribers: number;
          testimonials_count: number;
          faqs_count: number;
          media_count: number;
        }>(`
          SELECT
            (SELECT COUNT(*)::int FROM website_pages WHERE is_published = TRUE) AS published_pages,
            (SELECT COUNT(*)::int FROM website_pages WHERE page_type = 'legal') AS legal_pages,
            (SELECT COUNT(*)::int FROM website_blog_posts WHERE status = 'published') AS published_posts,
            (SELECT COUNT(*)::int FROM website_blog_posts WHERE status <> 'published') AS draft_posts,
            (SELECT COUNT(*)::int FROM website_inquiries WHERE status IN ('new', 'in_review', 'scheduled')) AS open_inquiries,
            (SELECT COUNT(*)::int FROM website_inquiries) AS total_inquiries,
            (SELECT COUNT(*)::int FROM website_newsletter_subscribers WHERE status = 'active') AS active_subscribers,
            (SELECT COUNT(*)::int FROM website_testimonials WHERE is_published = TRUE) AS testimonials_count,
            (SELECT COUNT(*)::int FROM website_faqs WHERE is_published = TRUE) AS faqs_count,
            (SELECT COUNT(*)::int FROM website_media) AS media_count
        `),
        client.query(
          `SELECT id, inquiry_type, name, email, phone, restaurant_name, subject, status, created_at
           FROM website_inquiries
           ORDER BY created_at DESC
           LIMIT 6`
        ),
        client.query(
          `SELECT p.id, p.title, p.slug, p.status, p.published_at, p.updated_at,
                  c.name AS category_name
           FROM website_blog_posts p
           LEFT JOIN website_blog_categories c ON c.id = p.category_id
           ORDER BY p.updated_at DESC
           LIMIT 6`
        )
      ]);

      return {
        stats: statsRes.rows[0],
        recentInquiries: recentInqRes.rows,
        recentPosts: recentPostsRes.rows
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// ========================
// WEBSITE GLOBAL SETTINGS (Brand, Contact, Header, Footer, Home Sections, Default SEO)
// ========================
superAdminWebsiteRouter.get('/settings', async (_req, res, next) => {
  try {
    await ensureWebsiteCmsSeeded();
    const row = await withSuperAdminContext(async (client) => {
      const r = await client.query(`SELECT * FROM website_settings WHERE id = 1`);
      return r.rows[0];
    });
    res.json({ success: true, data: row });
  } catch (err) {
    next(err);
  }
});

const WebsiteSettingsPatchSchema = z.object({
  siteName: z.string().trim().min(2).max(150).optional(),
  tagline: z.string().trim().max(220).optional(),
  description: z.string().trim().max(1000).optional(),
  logoUrl: z.string().trim().max(1000).optional().nullable(),
  faviconUrl: z.string().trim().max(1000).optional().nullable(),
  posAppUrl: z.string().trim().max(300).optional(),
  companyName: z.string().trim().min(2).max(180).optional(),
  primaryEmail: z.string().trim().email().max(160).optional(),
  supportEmail: z.string().trim().email().max(160).optional(),
  phone: z.string().trim().min(4).max(40).optional(),
  whatsappNumber: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(600).optional(),
  gstNumber: z.string().trim().max(30).optional().nullable(),
  copyrightText: z.string().trim().max(240).optional(),
  announcementEnabled: z.boolean().optional(),
  announcementText: z.string().trim().max(260).optional(),
  announcementLinkText: z.string().trim().max(60).optional().nullable(),
  announcementLinkUrl: z.string().trim().max(200).optional().nullable(),
  headerBgColor: z.string().trim().max(30).optional(),
  headerTextColor: z.string().trim().max(30).optional(),
  headerSticky: z.boolean().optional(),
  headerNav: z.array(z.any()).optional(),
  headerCtas: z.record(z.any()).optional(),
  footerConfig: z.record(z.any()).optional(),
  socialLinks: z.array(z.any()).optional(),
  homeSections: z.record(z.any()).optional(),
  defaultSeo: z.record(z.any()).optional()
});

superAdminWebsiteRouter.patch(
  '/settings',
  validateBody(WebsiteSettingsPatchSchema),
  async (req, res, next) => {
    try {
      await ensureWebsiteCmsSeeded();
      const b = req.body as z.infer<typeof WebsiteSettingsPatchSchema>;
      const updated = await withSuperAdminContext(async (client) => {
        const curRes = await client.query(`SELECT * FROM website_settings WHERE id = 1 FOR UPDATE`);
        const cur = curRes.rows[0];
        if (!cur) throw new NotFoundError('Website settings record not initialized');

        const r = await client.query(
          `UPDATE website_settings SET
             site_name = COALESCE($1, site_name),
             tagline = COALESCE($2, tagline),
             description = COALESCE($3, description),
             logo_url = $4,
             favicon_url = $5,
             pos_app_url = COALESCE($6, pos_app_url),
             company_name = COALESCE($7, company_name),
             primary_email = COALESCE($8, primary_email),
             support_email = COALESCE($9, support_email),
             phone = COALESCE($10, phone),
             whatsapp_number = $11,
             address = COALESCE($12, address),
             gst_number = $13,
             copyright_text = COALESCE($14, copyright_text),
             announcement_enabled = COALESCE($15, announcement_enabled),
             announcement_text = COALESCE($16, announcement_text),
             announcement_link_text = $17,
             announcement_link_url = $18,
             header_bg_color = COALESCE($19, header_bg_color),
             header_text_color = COALESCE($20, header_text_color),
             header_sticky = COALESCE($21, header_sticky),
             header_nav = COALESCE($22::jsonb, header_nav),
             header_ctas = COALESCE($23::jsonb, header_ctas),
             footer_config = COALESCE($24::jsonb, footer_config),
             social_links = COALESCE($25::jsonb, social_links),
             home_sections = COALESCE($26::jsonb, home_sections),
             default_seo = COALESCE($27::jsonb, default_seo),
             updated_by_user_id = $28
           WHERE id = 1
           RETURNING *`,
          [
            b.siteName ?? null,
            b.tagline ?? null,
            b.description ?? null,
            b.logoUrl !== undefined ? b.logoUrl || null : cur.logo_url,
            b.faviconUrl !== undefined ? b.faviconUrl || null : cur.favicon_url,
            b.posAppUrl ?? null,
            b.companyName ?? null,
            b.primaryEmail ?? null,
            b.supportEmail ?? null,
            b.phone ?? null,
            b.whatsappNumber !== undefined ? b.whatsappNumber || null : cur.whatsapp_number,
            b.address ?? null,
            b.gstNumber !== undefined ? b.gstNumber || null : cur.gst_number,
            b.copyrightText ?? null,
            b.announcementEnabled ?? null,
            b.announcementText ?? null,
            b.announcementLinkText !== undefined
              ? b.announcementLinkText || null
              : cur.announcement_link_text,
            b.announcementLinkUrl !== undefined
              ? b.announcementLinkUrl || null
              : cur.announcement_link_url,
            b.headerBgColor ?? null,
            b.headerTextColor ?? null,
            b.headerSticky ?? null,
            b.headerNav !== undefined ? JSON.stringify(b.headerNav) : null,
            b.headerCtas !== undefined ? JSON.stringify(b.headerCtas) : null,
            b.footerConfig !== undefined ? JSON.stringify(b.footerConfig) : null,
            b.socialLinks !== undefined ? JSON.stringify(b.socialLinks) : null,
            b.homeSections !== undefined ? JSON.stringify(b.homeSections) : null,
            b.defaultSeo !== undefined ? JSON.stringify(b.defaultSeo) : null,
            req.auth!.userId
          ]
        );

        await writeAuditLog(client, {
          tenantId: null,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'super_admin',
          action: 'WEBSITE_SETTINGS_UPDATED',
          entityType: 'website_settings',
          summary: `Updated public website settings (${Object.keys(b).join(', ')})`,
          ipAddress: req.ip
        });

        return r.rows[0];
      });

      triggerWebsiteRevalidation(['website-cms', 'website-home']);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

// ========================
// PAGES & LEGAL CMS (+ FULL SEO)
// ========================
const PageUpsertSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(SLUG_RE, 'Slug must use lowercase letters, numbers, and hyphens only')
    .min(2)
    .max(140),
  title: z.string().trim().min(2).max(180),
  pageType: z.enum(['core', 'legal', 'custom']).default('custom'),
  summary: z.string().trim().max(1000).optional().nullable(),
  contentHtml: z.string().default(''),
  heroEyebrow: z.string().trim().max(120).optional().nullable(),
  heroSubtitle: z.string().trim().max(800).optional().nullable(),
  heroImageUrl: z.string().trim().max(1000).optional().nullable(),
  sectionsJson: z.array(z.any()).optional(),
  isPublished: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).default(100),
  seoTitle: z.string().trim().max(180).optional().nullable(),
  metaDescription: z.string().trim().max(600).optional().nullable(),
  metaKeywords: z.string().trim().max(500).optional().nullable(),
  canonicalUrl: z.string().trim().max(500).optional().nullable(),
  ogTitle: z.string().trim().max(180).optional().nullable(),
  ogDescription: z.string().trim().max(600).optional().nullable(),
  ogImageUrl: z.string().trim().max(1000).optional().nullable(),
  twitterTitle: z.string().trim().max(180).optional().nullable(),
  twitterDescription: z.string().trim().max(600).optional().nullable(),
  twitterImageUrl: z.string().trim().max(1000).optional().nullable(),
  robotsIndex: z.boolean().default(true),
  robotsFollow: z.boolean().default(true),
  schemaJson: z.any().optional().nullable()
});

superAdminWebsiteRouter.get('/pages', async (req, res, next) => {
  try {
    await ensureWebsiteCmsSeeded();
    const pageType = typeof req.query.pageType === 'string' ? req.query.pageType.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const rows = await withSuperAdminContext(async (client) => {
      const params: unknown[] = [];
      const clauses: string[] = [];
      if (pageType && ['core', 'legal', 'custom'].includes(pageType)) {
        params.push(pageType);
        clauses.push(`page_type = $${params.length}`);
      }
      if (search) {
        params.push(`%${search}%`);
        clauses.push(`(title ILIKE $${params.length} OR slug ILIKE $${params.length})`);
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const r = await client.query(
        `SELECT * FROM website_pages ${whereSql} ORDER BY sort_order ASC, created_at ASC`,
        params
      );
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.post('/pages', validateBody(PageUpsertSchema), async (req, res, next) => {
  try {
    const b = req.body as z.infer<typeof PageUpsertSchema>;
    const schemaCheck = parseAndValidateSchemaJson(b.schemaJson);
    if (!schemaCheck.valid) throw new BadRequestError(schemaCheck.error);
    const cleanHtml = sanitizeHtmlContent(b.contentHtml);

    const created = await withSuperAdminContext(async (client) => {
      const dup = await client.query(`SELECT 1 FROM website_pages WHERE slug = $1`, [b.slug]);
      if (dup.rowCount) throw new ConflictError(`Page with slug "/${b.slug}" already exists`);

      const r = await client.query(
        `INSERT INTO website_pages (
          slug, title, page_type, summary, content_html, hero_eyebrow, hero_subtitle, hero_image_url,
          sections_json, is_published, sort_order, seo_title, meta_description, meta_keywords,
          canonical_url, og_title, og_description, og_image_url, twitter_title,
          twitter_description, twitter_image_url, robots_index, robots_follow, schema_json,
          updated_by_user_id
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15,
          $16, $17, $18, $19, $20, $21, $22, $23, $24::jsonb, $25
        ) RETURNING *`,
        [
          b.slug,
          b.title,
          b.pageType,
          b.summary ?? null,
          cleanHtml,
          b.heroEyebrow ?? null,
          b.heroSubtitle ?? null,
          b.heroImageUrl ?? null,
          JSON.stringify(b.sectionsJson || []),
          b.isPublished,
          b.sortOrder,
          b.seoTitle ?? null,
          b.metaDescription ?? null,
          b.metaKeywords ?? null,
          b.canonicalUrl ?? null,
          b.ogTitle ?? null,
          b.ogDescription ?? null,
          b.ogImageUrl ?? null,
          b.twitterTitle ?? null,
          b.twitterDescription ?? null,
          b.twitterImageUrl ?? null,
          b.robotsIndex,
          b.robotsFollow,
          schemaCheck.value ? JSON.stringify(schemaCheck.value) : null,
          req.auth!.userId
        ]
      );
      await writeAuditLog(client, {
        tenantId: null,
        actorUserId: req.auth!.userId,
        actorUsername: req.auth!.username,
        actorScope: 'super_admin',
        action: 'WEBSITE_PAGE_CREATED',
        entityType: 'website_page',
        entityId: r.rows[0].id,
        summary: `Created website page "${b.title}" (/${b.slug})`,
        ipAddress: req.ip
      });
      return r.rows[0];
    });

    triggerWebsiteRevalidation(['website-cms', `page-${b.slug}`]);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.patch(
  '/pages/:id',
  validateBody(PageUpsertSchema.partial()),
  async (req, res, next) => {
    try {
      const b = req.body as Partial<z.infer<typeof PageUpsertSchema>>;
      const schemaCheck =
        b.schemaJson !== undefined ? parseAndValidateSchemaJson(b.schemaJson) : null;
      if (schemaCheck && !schemaCheck.valid) throw new BadRequestError(schemaCheck.error);

      const updated = await withSuperAdminContext(async (client) => {
        const curRes = await client.query(`SELECT * FROM website_pages WHERE id = $1 FOR UPDATE`, [
          req.params.id
        ]);
        const cur = curRes.rows[0];
        if (!cur) throw new NotFoundError('Page not found');

        if (b.slug && b.slug !== cur.slug) {
          const dup = await client.query(
            `SELECT 1 FROM website_pages WHERE slug = $1 AND id <> $2`,
            [b.slug, req.params.id]
          );
          if (dup.rowCount) throw new ConflictError(`Slug "/${b.slug}" is already used by another page`);
        }

        const r = await client.query(
          `UPDATE website_pages SET
             slug = COALESCE($1, slug),
             title = COALESCE($2, title),
             page_type = COALESCE($3, page_type),
             summary = $4,
             content_html = COALESCE($5, content_html),
             hero_eyebrow = $6,
             hero_subtitle = $7,
             hero_image_url = $8,
             sections_json = COALESCE($9::jsonb, sections_json),
             is_published = COALESCE($10, is_published),
             sort_order = COALESCE($11, sort_order),
             seo_title = $12,
             meta_description = $13,
             meta_keywords = $14,
             canonical_url = $15,
             og_title = $16,
             og_description = $17,
             og_image_url = $18,
             twitter_title = $19,
             twitter_description = $20,
             twitter_image_url = $21,
             robots_index = COALESCE($22, robots_index),
             robots_follow = COALESCE($23, robots_follow),
             schema_json = $24::jsonb,
             updated_by_user_id = $25
           WHERE id = $26
           RETURNING *`,
          [
            b.slug ?? null,
            b.title ?? null,
            b.pageType ?? null,
            b.summary !== undefined ? b.summary || null : cur.summary,
            b.contentHtml !== undefined ? sanitizeHtmlContent(b.contentHtml) : null,
            b.heroEyebrow !== undefined ? b.heroEyebrow || null : cur.hero_eyebrow,
            b.heroSubtitle !== undefined ? b.heroSubtitle || null : cur.hero_subtitle,
            b.heroImageUrl !== undefined ? b.heroImageUrl || null : cur.hero_image_url,
            b.sectionsJson !== undefined ? JSON.stringify(b.sectionsJson) : null,
            b.isPublished ?? null,
            b.sortOrder ?? null,
            b.seoTitle !== undefined ? b.seoTitle || null : cur.seo_title,
            b.metaDescription !== undefined ? b.metaDescription || null : cur.meta_description,
            b.metaKeywords !== undefined ? b.metaKeywords || null : cur.meta_keywords,
            b.canonicalUrl !== undefined ? b.canonicalUrl || null : cur.canonical_url,
            b.ogTitle !== undefined ? b.ogTitle || null : cur.og_title,
            b.ogDescription !== undefined ? b.ogDescription || null : cur.og_description,
            b.ogImageUrl !== undefined ? b.ogImageUrl || null : cur.og_image_url,
            b.twitterTitle !== undefined ? b.twitterTitle || null : cur.twitter_title,
            b.twitterDescription !== undefined
              ? b.twitterDescription || null
              : cur.twitter_description,
            b.twitterImageUrl !== undefined ? b.twitterImageUrl || null : cur.twitter_image_url,
            b.robotsIndex ?? null,
            b.robotsFollow ?? null,
            schemaCheck
              ? schemaCheck.value
                ? JSON.stringify(schemaCheck.value)
                : null
              : cur.schema_json
              ? JSON.stringify(cur.schema_json)
              : null,
            req.auth!.userId,
            req.params.id
          ]
        );

        await writeAuditLog(client, {
          tenantId: null,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'super_admin',
          action: 'WEBSITE_PAGE_UPDATED',
          entityType: 'website_page',
          entityId: r.rows[0].id,
          summary: `Updated website page "${r.rows[0].title}" (/${r.rows[0].slug})`,
          ipAddress: req.ip
        });
        return r.rows[0];
      });

      triggerWebsiteRevalidation(['website-cms', `page-${updated.slug}`]);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

superAdminWebsiteRouter.delete('/pages/:id', async (req, res, next) => {
  try {
    const deleted = await withSuperAdminContext(async (client) => {
      const cur = await client.query<{ slug: string; page_type: string; title: string }>(
        `SELECT slug, page_type, title FROM website_pages WHERE id = $1`,
        [req.params.id]
      );
      if (!cur.rows[0]) throw new NotFoundError('Page not found');
      if (cur.rows[0].slug === 'home') {
        throw new BadRequestError('Core home page cannot be deleted; edit or unpublish sections instead.');
      }
      await client.query(`DELETE FROM website_pages WHERE id = $1`, [req.params.id]);
      await writeAuditLog(client, {
        tenantId: null,
        actorUserId: req.auth!.userId,
        actorUsername: req.auth!.username,
        actorScope: 'super_admin',
        action: 'WEBSITE_PAGE_DELETED',
        entityType: 'website_page',
        entityId: req.params.id,
        summary: `Deleted website page "${cur.rows[0].title}" (/${cur.rows[0].slug})`,
        ipAddress: req.ip
      });
      return cur.rows[0];
    });
    triggerWebsiteRevalidation(['website-cms', `page-${deleted.slug}`]);
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

// ========================
// BLOG CATEGORIES, TAGS & POSTS
// ========================
superAdminWebsiteRouter.get('/blog/categories', async (_req, res, next) => {
  try {
    const rows = await withSuperAdminContext(async (client) => {
      const r = await client.query(
        `SELECT c.*, (SELECT COUNT(*)::int FROM website_blog_posts p WHERE p.category_id = c.id) AS post_count
         FROM website_blog_categories c ORDER BY c.sort_order ASC, c.name ASC`
      );
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.post(
  '/blog/categories',
  validateBody(
    z.object({
      name: z.string().trim().min(2).max(100),
      slug: z.string().trim().toLowerCase().regex(SLUG_RE).min(2).max(120),
      description: z.string().trim().max(400).optional().nullable(),
      sortOrder: z.coerce.number().int().min(0).default(0)
    })
  ),
  async (req, res, next) => {
    try {
      const b = req.body;
      const cat = await withSuperAdminContext(async (client) => {
        const r = await client.query(
          `INSERT INTO website_blog_categories (name, slug, description, sort_order)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description
           RETURNING *`,
          [b.name, b.slug, b.description || null, b.sortOrder]
        );
        return r.rows[0];
      });
      triggerWebsiteRevalidation(['website-blog']);
      res.status(201).json({ success: true, data: cat });
    } catch (err) {
      next(err);
    }
  }
);

superAdminWebsiteRouter.delete('/blog/categories/:id', async (req, res, next) => {
  try {
    await withSuperAdminContext(async (client) => {
      const r = await client.query(`DELETE FROM website_blog_categories WHERE id = $1`, [req.params.id]);
      if (!r.rowCount) throw new NotFoundError('Category not found');
    });
    triggerWebsiteRevalidation(['website-blog']);
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.get('/blog/tags', async (_req, res, next) => {
  try {
    const rows = await withSuperAdminContext(async (client) => {
      const r = await client.query(`SELECT * FROM website_blog_tags ORDER BY name ASC`);
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.post(
  '/blog/tags',
  validateBody(
    z.object({
      name: z.string().trim().min(2).max(80),
      slug: z.string().trim().toLowerCase().regex(SLUG_RE).min(2).max(100)
    })
  ),
  async (req, res, next) => {
    try {
      const tag = await withSuperAdminContext(async (client) => {
        const r = await client.query(
          `INSERT INTO website_blog_tags (name, slug) VALUES ($1, $2)
           ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name RETURNING *`,
          [req.body.name, req.body.slug]
        );
        return r.rows[0];
      });
      res.status(201).json({ success: true, data: tag });
    } catch (err) {
      next(err);
    }
  }
);

superAdminWebsiteRouter.delete('/blog/tags/:id', async (req, res, next) => {
  try {
    await withSuperAdminContext(async (client) => {
      const r = await client.query(`DELETE FROM website_blog_tags WHERE id = $1`, [req.params.id]);
      if (!r.rowCount) throw new NotFoundError('Tag not found');
    });
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

const BlogPostSchema = z.object({
  categoryId: z.string().uuid().optional().nullable(),
  slug: z.string().trim().toLowerCase().regex(SLUG_RE).min(2).max(160),
  title: z.string().trim().min(3).max(200),
  excerpt: z.string().trim().max(1000).default(''),
  contentHtml: z.string().default(''),
  featuredImageUrl: z.string().trim().max(1000).optional().nullable(),
  featuredImageAlt: z.string().trim().max(220).optional().nullable(),
  authorName: z.string().trim().min(2).max(120).default('RestoKit Pos Editorial Team'),
  authorRole: z.string().trim().max(120).optional().nullable(),
  authorAvatarUrl: z.string().trim().max(1000).optional().nullable(),
  tags: z.array(z.string().trim().toLowerCase()).optional().default([]),
  readingTimeMinutes: z.coerce.number().int().min(1).max(60).optional(),
  status: z.enum(['draft', 'scheduled', 'published']).default('draft'),
  publishedAt: z.string().trim().optional().nullable(),
  isFeatured: z.boolean().default(false),
  seoTitle: z.string().trim().max(180).optional().nullable(),
  metaDescription: z.string().trim().max(600).optional().nullable(),
  metaKeywords: z.string().trim().max(500).optional().nullable(),
  canonicalUrl: z.string().trim().max(500).optional().nullable(),
  ogTitle: z.string().trim().max(180).optional().nullable(),
  ogDescription: z.string().trim().max(600).optional().nullable(),
  ogImageUrl: z.string().trim().max(1000).optional().nullable(),
  twitterTitle: z.string().trim().max(180).optional().nullable(),
  twitterDescription: z.string().trim().max(600).optional().nullable(),
  twitterImageUrl: z.string().trim().max(1000).optional().nullable(),
  robotsIndex: z.boolean().default(true),
  schemaJson: z.any().optional().nullable()
});

superAdminWebsiteRouter.get('/blog/posts', async (req, res, next) => {
  try {
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>, 20);
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId.trim() : '';

    const data = await withSuperAdminContext(async (client) => {
      const params: unknown[] = [];
      const clauses: string[] = [];
      if (status && ['draft', 'scheduled', 'published'].includes(status)) {
        params.push(status);
        clauses.push(`p.status = $${params.length}`);
      }
      if (categoryId) {
        params.push(categoryId);
        clauses.push(`p.category_id = $${params.length}`);
      }
      if (search) {
        params.push(`%${search}%`);
        clauses.push(`(p.title ILIKE $${params.length} OR p.slug ILIKE $${params.length} OR p.author_name ILIKE $${params.length})`);
      }
      const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const cnt = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM website_blog_posts p ${whereSql}`,
        params
      );
      params.push(limit, offset);
      const rows = await client.query(
        `SELECT p.*, c.name AS category_name, c.slug AS category_slug
         FROM website_blog_posts p
         LEFT JOIN website_blog_categories c ON c.id = p.category_id
         ${whereSql}
         ORDER BY p.is_featured DESC, COALESCE(p.published_at, p.created_at) DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );
      return {
        items: rows.rows,
        total: Number(cnt.rows[0]?.cnt || 0),
        page,
        limit
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.post('/blog/posts', validateBody(BlogPostSchema), async (req, res, next) => {
  try {
    const b = req.body as z.infer<typeof BlogPostSchema>;
    const schemaCheck = parseAndValidateSchemaJson(b.schemaJson);
    if (!schemaCheck.valid) throw new BadRequestError(schemaCheck.error);
    const cleanHtml = sanitizeHtmlContent(b.contentHtml);
    const readMins = b.readingTimeMinutes || estimateReadingMinutes(cleanHtml);

    const created = await withSuperAdminContext(async (client) => {
      const dup = await client.query(`SELECT 1 FROM website_blog_posts WHERE slug = $1`, [b.slug]);
      if (dup.rowCount) throw new ConflictError(`Blog post with slug "${b.slug}" already exists`);

      const r = await client.query(
        `INSERT INTO website_blog_posts (
          category_id, slug, title, excerpt, content_html, featured_image_url, featured_image_alt,
          author_name, author_role, author_avatar_url, tags, reading_time_minutes, status,
          published_at, is_featured, seo_title, meta_description, meta_keywords, canonical_url,
          og_title, og_description, og_image_url, twitter_title, twitter_description,
          twitter_image_url, robots_index, schema_json, updated_by_user_id
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13,
          COALESCE($14::timestamptz, CASE WHEN $13 = 'published' THEN NOW() ELSE NULL END),
          $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27::jsonb, $28
        ) RETURNING *`,
        [
          b.categoryId || null,
          b.slug,
          b.title,
          b.excerpt,
          cleanHtml,
          b.featuredImageUrl || null,
          b.featuredImageAlt || null,
          b.authorName,
          b.authorRole || null,
          b.authorAvatarUrl || null,
          JSON.stringify(b.tags || []),
          readMins,
          b.status,
          b.publishedAt || null,
          b.isFeatured,
          b.seoTitle || null,
          b.metaDescription || null,
          b.metaKeywords || null,
          b.canonicalUrl || null,
          b.ogTitle || null,
          b.ogDescription || null,
          b.ogImageUrl || null,
          b.twitterTitle || null,
          b.twitterDescription || null,
          b.twitterImageUrl || null,
          b.robotsIndex,
          schemaCheck.value ? JSON.stringify(schemaCheck.value) : null,
          req.auth!.userId
        ]
      );
      return r.rows[0];
    });

    triggerWebsiteRevalidation(['website-blog', 'website-cms']);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.patch(
  '/blog/posts/:id',
  validateBody(BlogPostSchema.partial()),
  async (req, res, next) => {
    try {
      const b = req.body as Partial<z.infer<typeof BlogPostSchema>>;
      const schemaCheck =
        b.schemaJson !== undefined ? parseAndValidateSchemaJson(b.schemaJson) : null;
      if (schemaCheck && !schemaCheck.valid) throw new BadRequestError(schemaCheck.error);

      const updated = await withSuperAdminContext(async (client) => {
        const curRes = await client.query(`SELECT * FROM website_blog_posts WHERE id = $1 FOR UPDATE`, [
          req.params.id
        ]);
        const cur = curRes.rows[0];
        if (!cur) throw new NotFoundError('Blog post not found');

        if (b.slug && b.slug !== cur.slug) {
          const dup = await client.query(
            `SELECT 1 FROM website_blog_posts WHERE slug = $1 AND id <> $2`,
            [b.slug, req.params.id]
          );
          if (dup.rowCount) throw new ConflictError(`Slug "${b.slug}" is already used by another post`);
        }

        const nextHtml =
          b.contentHtml !== undefined ? sanitizeHtmlContent(b.contentHtml) : cur.content_html;
        const nextStatus = b.status ?? cur.status;
        const nextPublishedAt =
          b.publishedAt !== undefined
            ? b.publishedAt || null
            : nextStatus === 'published' && !cur.published_at
            ? new Date().toISOString()
            : cur.published_at;

        const r = await client.query(
          `UPDATE website_blog_posts SET
             category_id = $1,
             slug = COALESCE($2, slug),
             title = COALESCE($3, title),
             excerpt = COALESCE($4, excerpt),
             content_html = $5,
             featured_image_url = $6,
             featured_image_alt = $7,
             author_name = COALESCE($8, author_name),
             author_role = $9,
             author_avatar_url = $10,
             tags = COALESCE($11::jsonb, tags),
             reading_time_minutes = COALESCE($12, reading_time_minutes),
             status = $13,
             published_at = $14::timestamptz,
             is_featured = COALESCE($15, is_featured),
             seo_title = $16,
             meta_description = $17,
             meta_keywords = $18,
             canonical_url = $19,
             og_title = $20,
             og_description = $21,
             og_image_url = $22,
             twitter_title = $23,
             twitter_description = $24,
             twitter_image_url = $25,
             robots_index = COALESCE($26, robots_index),
             schema_json = $27::jsonb,
             updated_by_user_id = $28
           WHERE id = $29
           RETURNING *`,
          [
            b.categoryId !== undefined ? b.categoryId || null : cur.category_id,
            b.slug ?? null,
            b.title ?? null,
            b.excerpt ?? null,
            nextHtml,
            b.featuredImageUrl !== undefined ? b.featuredImageUrl || null : cur.featured_image_url,
            b.featuredImageAlt !== undefined ? b.featuredImageAlt || null : cur.featured_image_alt,
            b.authorName ?? null,
            b.authorRole !== undefined ? b.authorRole || null : cur.author_role,
            b.authorAvatarUrl !== undefined ? b.authorAvatarUrl || null : cur.author_avatar_url,
            b.tags !== undefined ? JSON.stringify(b.tags) : null,
            b.readingTimeMinutes ?? null,
            nextStatus,
            nextPublishedAt,
            b.isFeatured ?? null,
            b.seoTitle !== undefined ? b.seoTitle || null : cur.seo_title,
            b.metaDescription !== undefined ? b.metaDescription || null : cur.meta_description,
            b.metaKeywords !== undefined ? b.metaKeywords || null : cur.meta_keywords,
            b.canonicalUrl !== undefined ? b.canonicalUrl || null : cur.canonical_url,
            b.ogTitle !== undefined ? b.ogTitle || null : cur.og_title,
            b.ogDescription !== undefined ? b.ogDescription || null : cur.og_description,
            b.ogImageUrl !== undefined ? b.ogImageUrl || null : cur.og_image_url,
            b.twitterTitle !== undefined ? b.twitterTitle || null : cur.twitter_title,
            b.twitterDescription !== undefined
              ? b.twitterDescription || null
              : cur.twitter_description,
            b.twitterImageUrl !== undefined ? b.twitterImageUrl || null : cur.twitter_image_url,
            b.robotsIndex ?? null,
            schemaCheck
              ? schemaCheck.value
                ? JSON.stringify(schemaCheck.value)
                : null
              : cur.schema_json
              ? JSON.stringify(cur.schema_json)
              : null,
            req.auth!.userId,
            req.params.id
          ]
        );
        return r.rows[0];
      });

      triggerWebsiteRevalidation(['website-blog', 'website-cms']);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

superAdminWebsiteRouter.delete('/blog/posts/:id', async (req, res, next) => {
  try {
    await withSuperAdminContext(async (client) => {
      const r = await client.query(`DELETE FROM website_blog_posts WHERE id = $1`, [req.params.id]);
      if (!r.rowCount) throw new NotFoundError('Blog post not found');
    });
    triggerWebsiteRevalidation(['website-blog', 'website-cms']);
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

// ========================
// TESTIMONIALS & FAQS
// ========================
const TestimonialSchema = z.object({
  authorName: z.string().trim().min(2).max(120),
  authorRole: z.string().trim().min(2).max(120),
  companyName: z.string().trim().min(2).max(150),
  city: z.string().trim().max(100).optional().nullable(),
  quote: z.string().trim().min(10).max(1500),
  rating: z.coerce.number().int().min(1).max(5).default(5),
  avatarUrl: z.string().trim().max(1000).optional().nullable(),
  isPublished: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).default(0)
});

superAdminWebsiteRouter.get('/testimonials', async (_req, res, next) => {
  try {
    const rows = await withSuperAdminContext(async (client) => {
      const r = await client.query(`SELECT * FROM website_testimonials ORDER BY sort_order ASC, created_at DESC`);
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.post('/testimonials', validateBody(TestimonialSchema), async (req, res, next) => {
  try {
    const b = req.body as z.infer<typeof TestimonialSchema>;
    const row = await withSuperAdminContext(async (client) => {
      const r = await client.query(
        `INSERT INTO website_testimonials (author_name, author_role, company_name, city, quote, rating, avatar_url, is_published, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
        [b.authorName, b.authorRole, b.companyName, b.city || null, b.quote, b.rating, b.avatarUrl || null, b.isPublished, b.sortOrder]
      );
      return r.rows[0];
    });
    triggerWebsiteRevalidation(['website-home', 'website-cms']);
    res.status(201).json({ success: true, data: row });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.patch('/testimonials/:id', validateBody(TestimonialSchema.partial()), async (req, res, next) => {
  try {
    const b = req.body;
    const row = await withSuperAdminContext(async (client) => {
      const cur = await client.query(`SELECT * FROM website_testimonials WHERE id = $1`, [req.params.id]);
      if (!cur.rows[0]) throw new NotFoundError('Testimonial not found');
      const r = await client.query(
        `UPDATE website_testimonials SET
           author_name = COALESCE($1, author_name),
           author_role = COALESCE($2, author_role),
           company_name = COALESCE($3, company_name),
           city = $4,
           quote = COALESCE($5, quote),
           rating = COALESCE($6, rating),
           avatar_url = $7,
           is_published = COALESCE($8, is_published),
           sort_order = COALESCE($9, sort_order)
         WHERE id = $10 RETURNING *`,
        [
          b.authorName ?? null,
          b.authorRole ?? null,
          b.companyName ?? null,
          b.city !== undefined ? b.city || null : cur.rows[0].city,
          b.quote ?? null,
          b.rating ?? null,
          b.avatarUrl !== undefined ? b.avatarUrl || null : cur.rows[0].avatar_url,
          b.isPublished ?? null,
          b.sortOrder ?? null,
          req.params.id
        ]
      );
      return r.rows[0];
    });
    triggerWebsiteRevalidation(['website-home', 'website-cms']);
    res.json({ success: true, data: row });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.delete('/testimonials/:id', async (req, res, next) => {
  try {
    await withSuperAdminContext(async (client) => {
      const r = await client.query(`DELETE FROM website_testimonials WHERE id = $1`, [req.params.id]);
      if (!r.rowCount) throw new NotFoundError('Testimonial not found');
    });
    triggerWebsiteRevalidation(['website-home', 'website-cms']);
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

const FaqSchema = z.object({
  category: z.string().trim().min(2).max(80).default('General'),
  question: z.string().trim().min(5).max(500),
  answer: z.string().trim().min(5).max(3000),
  isPublished: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).default(0)
});

superAdminWebsiteRouter.get('/faqs', async (_req, res, next) => {
  try {
    const rows = await withSuperAdminContext(async (client) => {
      const r = await client.query(`SELECT * FROM website_faqs ORDER BY sort_order ASC, created_at ASC`);
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.post('/faqs', validateBody(FaqSchema), async (req, res, next) => {
  try {
    const b = req.body as z.infer<typeof FaqSchema>;
    const row = await withSuperAdminContext(async (client) => {
      const r = await client.query(
        `INSERT INTO website_faqs (category, question, answer, is_published, sort_order)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [b.category, b.question, b.answer, b.isPublished, b.sortOrder]
      );
      return r.rows[0];
    });
    triggerWebsiteRevalidation(['website-home', 'website-cms']);
    res.status(201).json({ success: true, data: row });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.patch('/faqs/:id', validateBody(FaqSchema.partial()), async (req, res, next) => {
  try {
    const b = req.body;
    const row = await withSuperAdminContext(async (client) => {
      const r = await client.query(
        `UPDATE website_faqs SET
           category = COALESCE($1, category),
           question = COALESCE($2, question),
           answer = COALESCE($3, answer),
           is_published = COALESCE($4, is_published),
           sort_order = COALESCE($5, sort_order)
         WHERE id = $6 RETURNING *`,
        [b.category ?? null, b.question ?? null, b.answer ?? null, b.isPublished ?? null, b.sortOrder ?? null, req.params.id]
      );
      if (!r.rows[0]) throw new NotFoundError('FAQ not found');
      return r.rows[0];
    });
    triggerWebsiteRevalidation(['website-home', 'website-cms']);
    res.json({ success: true, data: row });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.delete('/faqs/:id', async (req, res, next) => {
  try {
    await withSuperAdminContext(async (client) => {
      const r = await client.query(`DELETE FROM website_faqs WHERE id = $1`, [req.params.id]);
      if (!r.rowCount) throw new NotFoundError('FAQ not found');
    });
    triggerWebsiteRevalidation(['website-home', 'website-cms']);
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

// ========================
// INQUIRIES, DEMO REQUESTS, MEETINGS & NEWSLETTER SUBSCRIBERS
// ========================
superAdminWebsiteRouter.get('/inquiries', async (req, res, next) => {
  try {
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>, 25);
    const inquiryType = typeof req.query.inquiryType === 'string' ? req.query.inquiryType.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const data = await withSuperAdminContext(async (client) => {
      const params: unknown[] = [];
      const clauses: string[] = [];
      if (inquiryType && ['contact', 'demo', 'meeting', 'support'].includes(inquiryType)) {
        params.push(inquiryType);
        clauses.push(`inquiry_type = $${params.length}`);
      }
      if (status && ['new', 'in_review', 'scheduled', 'resolved', 'archived'].includes(status)) {
        params.push(status);
        clauses.push(`status = $${params.length}`);
      }
      if (search) {
        params.push(`%${search}%`);
        clauses.push(
          `(name ILIKE $${params.length} OR email ILIKE $${params.length} OR COALESCE(restaurant_name, '') ILIKE $${params.length} OR COALESCE(subject, '') ILIKE $${params.length} OR COALESCE(phone, '') ILIKE $${params.length})`
        );
      }
      const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const cnt = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM website_inquiries ${whereSql}`,
        params
      );
      params.push(limit, offset);
      const rows = await client.query(
        `SELECT * FROM website_inquiries ${whereSql} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );
      return {
        items: rows.rows,
        total: Number(cnt.rows[0]?.cnt || 0),
        page,
        limit
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.patch(
  '/inquiries/:id',
  validateBody(
    z.object({
      status: z.enum(['new', 'in_review', 'scheduled', 'resolved', 'archived']).optional(),
      adminNotes: z.string().trim().max(2000).optional().nullable()
    })
  ),
  async (req, res, next) => {
    try {
      const row = await withSuperAdminContext(async (client) => {
        const cur = await client.query(`SELECT * FROM website_inquiries WHERE id = $1`, [req.params.id]);
        if (!cur.rows[0]) throw new NotFoundError('Inquiry not found');
        const r = await client.query(
          `UPDATE website_inquiries SET
             status = COALESCE($1, status),
             admin_notes = $2
           WHERE id = $3 RETURNING *`,
          [
            req.body.status ?? null,
            req.body.adminNotes !== undefined ? req.body.adminNotes || null : cur.rows[0].admin_notes,
            req.params.id
          ]
        );
        return r.rows[0];
      });
      res.json({ success: true, data: row });
    } catch (err) {
      next(err);
    }
  }
);

superAdminWebsiteRouter.delete('/inquiries/:id', async (req, res, next) => {
  try {
    await withSuperAdminContext(async (client) => {
      const r = await client.query(`DELETE FROM website_inquiries WHERE id = $1`, [req.params.id]);
      if (!r.rowCount) throw new NotFoundError('Inquiry not found');
    });
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.get('/subscribers', async (req, res, next) => {
  try {
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>, 25);
    const data = await withSuperAdminContext(async (client) => {
      const params: unknown[] = [];
      let where = '';
      if (search) {
        params.push(`%${search}%`);
        where = `WHERE email ILIKE $1 OR COALESCE(name, '') ILIKE $1`;
      }
      const cnt = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM website_newsletter_subscribers ${where}`,
        params
      );
      params.push(limit, offset);
      const rows = await client.query(
        `SELECT * FROM website_newsletter_subscribers ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );
      return {
        items: rows.rows,
        total: Number(cnt.rows[0]?.cnt || 0),
        page,
        limit
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.patch(
  '/subscribers/:id',
  validateBody(z.object({ status: z.enum(['active', 'unsubscribed']) })),
  async (req, res, next) => {
    try {
      const row = await withSuperAdminContext(async (client) => {
        const r = await client.query(
          `UPDATE website_newsletter_subscribers SET status = $1 WHERE id = $2 RETURNING *`,
          [req.body.status, req.params.id]
        );
        if (!r.rows[0]) throw new NotFoundError('Subscriber not found');
        return r.rows[0];
      });
      res.json({ success: true, data: row });
    } catch (err) {
      next(err);
    }
  }
);

superAdminWebsiteRouter.delete('/subscribers/:id', async (req, res, next) => {
  try {
    await withSuperAdminContext(async (client) => {
      const r = await client.query(`DELETE FROM website_newsletter_subscribers WHERE id = $1`, [req.params.id]);
      if (!r.rowCount) throw new NotFoundError('Subscriber not found');
    });
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

// ========================
// MEDIA LIBRARY
// ========================
superAdminWebsiteRouter.get('/media', async (req, res, next) => {
  try {
    const folder = typeof req.query.folder === 'string' ? req.query.folder.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const rows = await withSuperAdminContext(async (client) => {
      const params: unknown[] = [];
      const clauses: string[] = [];
      if (folder) {
        params.push(folder);
        clauses.push(`folder = $${params.length}`);
      }
      if (search) {
        params.push(`%${search}%`);
        clauses.push(`(title ILIKE $${params.length} OR alt_text ILIKE $${params.length} OR file_name ILIKE $${params.length})`);
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const r = await client.query(`SELECT * FROM website_media ${where} ORDER BY created_at DESC`, params);
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.post('/media/upload', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new BadRequestError('Image file is required (field name: file)');
    }
    const stored = await storeWebsiteMediaFile({ file: req.file, maxSizeMb: 8 });
    const title =
      (typeof req.body?.title === 'string' && req.body.title.trim()) ||
      req.file.originalname.replace(/\.[^.]+$/, '');
    const altText = (typeof req.body?.altText === 'string' && req.body.altText.trim()) || title;
    const folder = (typeof req.body?.folder === 'string' && req.body.folder.trim()) || 'general';

    const row = await withSuperAdminContext(async (client) => {
      const r = await client.query(
        `INSERT INTO website_media (
          id, title, alt_text, folder, file_name, mime_type, size_bytes,
          storage_provider, storage_bucket, storage_path, public_url, uploaded_by_user_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
        [
          stored.mediaId,
          title.slice(0, 180),
          altText.slice(0, 240),
          folder.slice(0, 60),
          req.file!.originalname.slice(0, 255),
          req.file!.mimetype,
          stored.sizeBytes,
          stored.storageProvider,
          stored.storageBucket,
          stored.storagePath,
          stored.publicUrl,
          req.auth!.userId
        ]
      );
      return r.rows[0];
    });

    res.status(201).json({ success: true, data: row });
  } catch (err) {
    next(err);
  }
});

superAdminWebsiteRouter.patch(
  '/media/:id',
  validateBody(
    z.object({
      title: z.string().trim().min(1).max(180).optional(),
      altText: z.string().trim().max(240).optional(),
      folder: z.string().trim().min(1).max(60).optional()
    })
  ),
  async (req, res, next) => {
    try {
      const row = await withSuperAdminContext(async (client) => {
        const r = await client.query(
          `UPDATE website_media SET
             title = COALESCE($1, title),
             alt_text = COALESCE($2, alt_text),
             folder = COALESCE($3, folder)
           WHERE id = $4 RETURNING *`,
          [req.body.title ?? null, req.body.altText ?? null, req.body.folder ?? null, req.params.id]
        );
        if (!r.rows[0]) throw new NotFoundError('Media item not found');
        return r.rows[0];
      });
      res.json({ success: true, data: row });
    } catch (err) {
      next(err);
    }
  }
);

superAdminWebsiteRouter.delete('/media/:id', async (req, res, next) => {
  try {
    await withSuperAdminContext(async (client) => {
      const r = await client.query(`DELETE FROM website_media WHERE id = $1`, [req.params.id]);
      if (!r.rowCount) throw new NotFoundError('Media item not found');
    });
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});
