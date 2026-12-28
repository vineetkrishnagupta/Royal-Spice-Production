import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { withAuthBypassContext } from '../../db/pool.js';
import { ensureWebsiteCmsSeeded } from '../../db/seedWebsiteCms.js';
import { validateBody } from '../../middleware/validate.js';
import { BadRequestError, NotFoundError } from '../../utils/errors.js';
import { parsePagination } from '../../utils/pagination.js';
import { readWebsiteLocalFile } from './website.storage.js';

export const publicWebsiteRouter = Router();

const publicLeadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 200 : 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many submissions from this IP. Please try again in a few minutes.'
    }
  }
});

const SLUG_ALIASES: Record<string, string> = {
  'refund-policy': 'refund-cancellation-policy',
  'shipping-policy': 'shipping-delivery-policy'
};

async function fetchActivePlans(client: any) {
  const plansRes = await client.query(
    `SELECT id, name, code, description, tagline, cta_label, is_popular,
            marketing_features, price_inr, billing_cycle, duration_days, trial_days,
            user_limit, branch_limit, table_limit, monthly_order_limit, is_default_trial
     FROM subscription_plans
     WHERE is_active = TRUE
     ORDER BY sort_order ASC, price_inr ASC`
  );
  return plansRes.rows.map((p: any) => ({
    id: p.id,
    name: p.name,
    code: p.code,
    description: p.description,
    tagline: p.tagline,
    ctaLabel: p.cta_label || 'Get Started',
    isPopular: Boolean(p.is_popular),
    marketingFeatures: Array.isArray(p.marketing_features) ? p.marketing_features : [],
    priceInr: Number(p.price_inr),
    billingCycle: p.billing_cycle,
    durationDays: p.duration_days,
    trialDays: p.trial_days,
    limits: {
      users: p.user_limit,
      branches: p.branch_limit,
      tables: p.table_limit,
      monthlyOrders: p.monthly_order_limit
    },
    isDefaultTrial: Boolean(p.is_default_trial)
  }));
}

publicWebsiteRouter.get('/bootstrap', async (_req, res, next) => {
  try {
    await ensureWebsiteCmsSeeded();
    const data = await withAuthBypassContext(async (client) => {
      const [settingsRes, plans, pagesRes] = await Promise.all([
        client.query(`SELECT * FROM website_settings WHERE id = 1`),
        fetchActivePlans(client),
        client.query(
          `SELECT slug, title, page_type, summary, is_published
           FROM website_pages
           WHERE is_published = TRUE
           ORDER BY sort_order ASC, title ASC`
        )
      ]);
      return {
        settings: settingsRes.rows[0] || null,
        plans,
        pages: pagesRes.rows
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

publicWebsiteRouter.get('/home', async (_req, res, next) => {
  try {
    await ensureWebsiteCmsSeeded();
    const data = await withAuthBypassContext(async (client) => {
      const [settingsRes, homePageRes, plans, testimonialsRes, faqsRes, postsRes] =
        await Promise.all([
          client.query(`SELECT * FROM website_settings WHERE id = 1`),
          client.query(
            `SELECT * FROM website_pages WHERE slug = 'home' AND is_published = TRUE LIMIT 1`
          ),
          fetchActivePlans(client),
          client.query(
            `SELECT id, author_name, author_role, company_name, city, quote, rating, avatar_url
             FROM website_testimonials
             WHERE is_published = TRUE
             ORDER BY sort_order ASC, created_at DESC`
          ),
          client.query(
            `SELECT id, category, question, answer
             FROM website_faqs
             WHERE is_published = TRUE
             ORDER BY sort_order ASC, created_at ASC`
          ),
          client.query(
            `SELECT p.id, p.slug, p.title, p.excerpt, p.featured_image_url, p.featured_image_alt,
                    p.author_name, p.author_role, p.tags, p.reading_time_minutes,
                    p.published_at, p.is_featured,
                    c.name AS category_name, c.slug AS category_slug
             FROM website_blog_posts p
             LEFT JOIN website_blog_categories c ON c.id = p.category_id
             WHERE (p.status = 'published' OR (p.status = 'scheduled' AND p.published_at <= NOW()))
             ORDER BY p.is_featured DESC, COALESCE(p.published_at, p.created_at) DESC
             LIMIT 3`
          )
        ]);

      return {
        settings: settingsRes.rows[0] || null,
        homePage: homePageRes.rows[0] || null,
        plans,
        testimonials: testimonialsRes.rows,
        faqs: faqsRes.rows,
        featuredPosts: postsRes.rows
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

publicWebsiteRouter.get('/pages/:slug', async (req, res, next) => {
  try {
    await ensureWebsiteCmsSeeded();
    const rawSlug = String(req.params.slug || '').trim().toLowerCase();
    const resolvedSlug = SLUG_ALIASES[rawSlug] || rawSlug;

    const data = await withAuthBypassContext(async (client) => {
      const [settingsRes, pageRes, faqsRes, testimonialsRes, plans] = await Promise.all([
        client.query(`SELECT * FROM website_settings WHERE id = 1`),
        client.query(
          `SELECT * FROM website_pages WHERE slug = $1 AND is_published = TRUE LIMIT 1`,
          [resolvedSlug]
        ),
        resolvedSlug === 'faq' || resolvedSlug === 'pricing'
          ? client.query(
              `SELECT id, category, question, answer
               FROM website_faqs WHERE is_published = TRUE ORDER BY sort_order ASC, created_at ASC`
            )
          : Promise.resolve({ rows: [] }),
        resolvedSlug === 'about' || resolvedSlug === 'solutions'
          ? client.query(
              `SELECT id, author_name, author_role, company_name, city, quote, rating, avatar_url
               FROM website_testimonials WHERE is_published = TRUE ORDER BY sort_order ASC`
            )
          : Promise.resolve({ rows: [] }),
        resolvedSlug === 'pricing' ? fetchActivePlans(client) : Promise.resolve([])
      ]);

      if (!pageRes.rows[0]) {
        throw new NotFoundError('Page not found');
      }

      return {
        settings: settingsRes.rows[0] || null,
        page: pageRes.rows[0],
        faqs: faqsRes.rows,
        testimonials: testimonialsRes.rows,
        plans
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

publicWebsiteRouter.get('/blog', async (req, res, next) => {
  try {
    await ensureWebsiteCmsSeeded();
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>, 9);
    const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
    const tag = typeof req.query.tag === 'string' ? req.query.tag.trim().toLowerCase() : '';

    const data = await withAuthBypassContext(async (client) => {
      const params: unknown[] = [];
      let where = `(p.status = 'published' OR (p.status = 'scheduled' AND p.published_at <= NOW()))`;

      if (category) {
        params.push(category);
        where += ` AND c.slug = $${params.length}`;
      }
      if (tag) {
        params.push(JSON.stringify([tag]));
        where += ` AND p.tags @> $${params.length}::jsonb`;
      }
      if (search) {
        params.push(`%${search}%`);
        where += ` AND (p.title ILIKE $${params.length} OR p.excerpt ILIKE $${params.length} OR p.author_name ILIKE $${params.length})`;
      }

      const [settingsRes, categoriesRes, tagsRes, cntRes] = await Promise.all([
        client.query(`SELECT * FROM website_settings WHERE id = 1`),
        client.query(
          `SELECT id, name, slug, description,
                  (SELECT COUNT(*)::int FROM website_blog_posts p2
                   WHERE p2.category_id = c.id
                     AND (p2.status = 'published' OR (p2.status = 'scheduled' AND p2.published_at <= NOW()))) AS post_count
           FROM website_blog_categories c
           ORDER BY c.sort_order ASC, c.name ASC`
        ),
        client.query(`SELECT id, name, slug FROM website_blog_tags ORDER BY name ASC`),
        client.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt
           FROM website_blog_posts p
           LEFT JOIN website_blog_categories c ON c.id = p.category_id
           WHERE ${where}`,
          params
        )
      ]);

      params.push(limit, offset);
      const postsRes = await client.query(
        `SELECT p.id, p.slug, p.title, p.excerpt, p.featured_image_url, p.featured_image_alt,
                p.author_name, p.author_role, p.author_avatar_url, p.tags,
                p.reading_time_minutes, p.published_at, p.is_featured,
                c.name AS category_name, c.slug AS category_slug
         FROM website_blog_posts p
         LEFT JOIN website_blog_categories c ON c.id = p.category_id
         WHERE ${where}
         ORDER BY p.is_featured DESC, COALESCE(p.published_at, p.created_at) DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      return {
        settings: settingsRes.rows[0] || null,
        categories: categoriesRes.rows,
        tags: tagsRes.rows,
        items: postsRes.rows,
        total: Number(cntRes.rows[0]?.cnt || 0),
        page,
        limit
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

publicWebsiteRouter.get('/blog/:slug', async (req, res, next) => {
  try {
    await ensureWebsiteCmsSeeded();
    const slug = String(req.params.slug || '').trim().toLowerCase();

    const data = await withAuthBypassContext(async (client) => {
      const [settingsRes, postRes] = await Promise.all([
        client.query(`SELECT * FROM website_settings WHERE id = 1`),
        client.query(
          `SELECT p.*, c.name AS category_name, c.slug AS category_slug
           FROM website_blog_posts p
           LEFT JOIN website_blog_categories c ON c.id = p.category_id
           WHERE p.slug = $1
             AND (p.status = 'published' OR (p.status = 'scheduled' AND p.published_at <= NOW()))
           LIMIT 1`,
          [slug]
        )
      ]);

      const post = postRes.rows[0];
      if (!post) throw new NotFoundError('Article not found');

      const relatedRes = await client.query(
        `SELECT p.id, p.slug, p.title, p.excerpt, p.featured_image_url, p.featured_image_alt,
                p.author_name, p.reading_time_minutes, p.published_at,
                c.name AS category_name, c.slug AS category_slug
         FROM website_blog_posts p
         LEFT JOIN website_blog_categories c ON c.id = p.category_id
         WHERE p.id <> $1
           AND (p.status = 'published' OR (p.status = 'scheduled' AND p.published_at <= NOW()))
         ORDER BY (p.category_id = $2) DESC, COALESCE(p.published_at, p.created_at) DESC
         LIMIT 3`,
        [post.id, post.category_id]
      );

      return {
        settings: settingsRes.rows[0] || null,
        post,
        relatedPosts: relatedRes.rows
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

publicWebsiteRouter.get('/sitemap-data', async (_req, res, next) => {
  try {
    await ensureWebsiteCmsSeeded();
    const data = await withAuthBypassContext(async (client) => {
      const [settingsRes, pagesRes, postsRes] = await Promise.all([
        client.query(`SELECT default_seo FROM website_settings WHERE id = 1`),
        client.query(
          `SELECT slug, page_type, updated_at
           FROM website_pages
           WHERE is_published = TRUE AND robots_index = TRUE
           ORDER BY sort_order ASC`
        ),
        client.query(
          `SELECT slug, COALESCE(updated_at, published_at, created_at) AS updated_at
           FROM website_blog_posts
           WHERE (status = 'published' OR (status = 'scheduled' AND published_at <= NOW()))
             AND robots_index = TRUE
           ORDER BY COALESCE(published_at, created_at) DESC`
        )
      ]);
      return {
        defaultSeo: settingsRes.rows[0]?.default_seo || {},
        pages: pagesRes.rows,
        posts: postsRes.rows
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

publicWebsiteRouter.get('/media/:mediaId/content', async (req, res, next) => {
  try {
    const mediaId = String(req.params.mediaId || '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(mediaId)) {
      throw new BadRequestError('Invalid media identifier');
    }

    const row = await withAuthBypassContext(async (client) => {
      const r = await client.query<{
        id: string;
        storage_provider: string;
        storage_path: string;
        mime_type: string;
        public_url: string;
      }>(`SELECT id, storage_provider, storage_path, mime_type, public_url FROM website_media WHERE id = $1`, [
        mediaId
      ]);
      return r.rows[0];
    });
    if (!row) throw new NotFoundError('Media file not found');

    if (row.storage_provider === 'supabase' && /^https?:\/\//i.test(row.public_url)) {
      res.redirect(row.public_url);
      return;
    }

    const buf = await readWebsiteLocalFile(row.storage_path);
    res.setHeader('Content-Type', row.mime_type);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

const InquirySchema = z.object({
  inquiryType: z.enum(['contact', 'demo', 'meeting', 'support']).default('contact'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(140),
  email: z.string().trim().email('Enter a valid email address').max(160),
  phone: z.string().trim().max(40).optional().nullable(),
  restaurantName: z.string().trim().max(160).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  subject: z.string().trim().max(200).optional().nullable(),
  message: z.string().trim().min(4, 'Please enter a brief message').max(3000),
  preferredDate: z.string().trim().max(40).optional().nullable(),
  preferredTime: z.string().trim().max(40).optional().nullable(),
  teamSize: z.string().trim().max(40).optional().nullable(),
  sourcePage: z.string().trim().max(120).optional().nullable()
});

publicWebsiteRouter.post('/inquiries', publicLeadLimiter, validateBody(InquirySchema), async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const b = req.body as z.infer<typeof InquirySchema>;
    const created = await withAuthBypassContext(async (client) => {
      const r = await client.query(
        `INSERT INTO website_inquiries (
          inquiry_type, name, email, phone, restaurant_name, city, subject,
          message, preferred_date, preferred_time, team_size, source_page, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'new')
        RETURNING id, inquiry_type, status, created_at`,
        [
          b.inquiryType,
          b.name,
          b.email.toLowerCase(),
          b.phone || null,
          b.restaurantName || null,
          b.city || null,
          b.subject || null,
          b.message,
          b.preferredDate || null,
          b.preferredTime || null,
          b.teamSize || null,
          b.sourcePage || null
        ]
      );
      return r.rows[0];
    });
    res.status(201).json({
      success: true,
      data: {
        inquiry: created,
        message: 'Thank you! Your request has been received cleanly by our team.'
      }
    });
  } catch (err) {
    next(err);
  }
});

const NewsletterSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(160),
  name: z.string().trim().max(140).optional().nullable(),
  source: z.string().trim().max(100).optional().nullable()
});

publicWebsiteRouter.post('/newsletter', publicLeadLimiter, validateBody(NewsletterSchema), async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const b = req.body as z.infer<typeof NewsletterSchema>;
    const sub = await withAuthBypassContext(async (client) => {
      const r = await client.query(
        `INSERT INTO website_newsletter_subscribers (email, name, status, source)
         VALUES ($1, $2, 'active', $3)
         ON CONFLICT (email) DO UPDATE
           SET name = COALESCE(EXCLUDED.name, website_newsletter_subscribers.name),
               status = 'active',
               source = COALESCE(EXCLUDED.source, website_newsletter_subscribers.source)
         RETURNING id, email, status, created_at`,
        [b.email.toLowerCase(), b.name || null, b.source || 'footer']
      );
      return r.rows[0];
    });
    res.status(201).json({
      success: true,
      data: {
        subscriber: sub,
        message: 'Subscribed successfully for RestoKit Pos product updates.'
      }
    });
  } catch (err) {
    next(err);
  }
});
