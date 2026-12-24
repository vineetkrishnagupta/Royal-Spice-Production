import bcrypt from 'bcryptjs';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { runInSavepoint } from '../../db/pool.js';
import { loadAppConfig } from '../../config/config.js';
import {
  authenticate,
  requireActiveSubscription,
  requirePermission,
  requireTenantUser,
  withReqTenant
} from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { writeAuditLog } from '../../utils/audit.js';
import {
  buildCsv,
  extractCsvTextFromUpload,
  parseBoolCsv,
  parseCsv,
  pickCsvField,
  uploadCsv
} from '../../utils/csv.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import {
  optionalAadhaarSchema,
  optionalDateIsoSchema,
  optionalEmailSchema,
  optionalIfscSchema,
  optionalIndianMobileSchema,
  optionalPanSchema,
  optionalPinCodeSchema
} from '../../utils/validators.js';
import { parsePagination } from '../../utils/pagination.js';
import { storeUploadedImage } from '../files/storage.service.js';

export const staffRouter = Router();
const cfg = loadAppConfig();
const uploadPhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: cfg.uploads.maxImageSizeMb * 1024 * 1024 }
});

function optionalTextSchema(maxLen: number) {
  return z.preprocess((val) => {
    if (val === undefined || val === null) return val;
    if (typeof val !== 'string') return val;
    const t = val.trim();
    return t === '' ? null : t;
  }, z.string().max(maxLen).nullable().optional());
}

const optionalSalarySchema = z.preprocess((val) => {
  if (val === undefined || val === null || val === '') return val === '' ? null : val;
  return val;
}, z.coerce.number().min(0, 'Salary cannot be negative').max(10_000_000).nullable().optional());

const STAFF_DETAIL_SELECT_COLS = `
  u.id, u.username, u.full_name, u.mobile, u.email, u.branch_id,
  u.is_active, u.must_change_password, u.last_login_at, u.created_at, u.updated_at,
  u.photo_file_id, u.photo_url,
  u.employee_code, u.gender, TO_CHAR(u.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
  u.blood_group, u.father_or_spouse_name, u.marital_status,
  u.aadhaar_number, u.pan_number,
  u.address, u.city, u.state, u.pin_code,
  u.designation, u.department, TO_CHAR(u.joining_date, 'YYYY-MM-DD') AS joining_date,
  u.employment_type, u.shift_timing, u.monthly_salary,
  u.bank_account_holder, u.bank_account_number, u.bank_ifsc, u.bank_name,
  u.emergency_contact_name, u.emergency_contact_phone, u.emergency_contact_relation,
  u.qualifications, u.experience_summary, u.notes
`;

const STAFF_BIODATA_SCHEMA_SHAPE = {
  employeeCode: optionalTextSchema(40),
  gender: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
    z.enum(['male', 'female', 'other', 'prefer_not_to_say']).nullable().optional()
  ),
  dateOfBirth: optionalDateIsoSchema,
  bloodGroup: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
    z.enum(['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']).nullable().optional()
  ),
  fatherOrSpouseName: optionalTextSchema(150),
  maritalStatus: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
    z.enum(['single', 'married', 'other']).nullable().optional()
  ),
  aadhaarNumber: optionalAadhaarSchema,
  panNumber: optionalPanSchema,
  address: optionalTextSchema(600),
  city: optionalTextSchema(100),
  state: optionalTextSchema(100),
  pinCode: optionalPinCodeSchema,
  designation: optionalTextSchema(100),
  department: optionalTextSchema(100),
  joiningDate: optionalDateIsoSchema,
  employmentType: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
    z.enum(['full_time', 'part_time', 'contract', 'intern']).nullable().optional()
  ),
  shiftTiming: optionalTextSchema(100),
  monthlySalary: optionalSalarySchema,
  bankAccountHolder: optionalTextSchema(150),
  bankAccountNumber: optionalTextSchema(40),
  bankIfsc: optionalIfscSchema,
  bankName: optionalTextSchema(120),
  emergencyContactName: optionalTextSchema(150),
  emergencyContactPhone: optionalIndianMobileSchema,
  emergencyContactRelation: optionalTextSchema(60),
  qualifications: optionalTextSchema(250),
  experienceSummary: optionalTextSchema(250),
  notes: optionalTextSchema(1000)
};

staffRouter.use(authenticate, requireTenantUser);

staffRouter.get('/users', requirePermission('staff:view', 'staff:manage'), async (req, res, next) => {
  try {
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>);
    const data = await withReqTenant(req, async (client) => {
      const params: unknown[] = [req.auth!.tenantId];
      let where = `u.tenant_id = $1 AND u.user_scope = 'tenant_user' AND u.archived_at IS NULL`;
      if (search) {
        params.push(`%${search}%`);
        where += ` AND (u.username ILIKE $${params.length} OR u.full_name ILIKE $${params.length} OR u.mobile ILIKE $${params.length} OR COALESCE(u.employee_code, '') ILIKE $${params.length} OR COALESCE(u.designation, '') ILIKE $${params.length})`;
      }

      const countRes = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM app_users u WHERE ${where}`,
        params
      );

      params.push(limit, offset);
      const usersRes = await client.query(
        `SELECT u.id, u.username, u.full_name, u.mobile, u.email, u.branch_id,
                u.is_active, u.must_change_password, u.last_login_at, u.created_at,
                u.photo_url, u.employee_code, u.designation, u.department,
                TO_CHAR(u.joining_date, 'YYYY-MM-DD') AS joining_date,
                u.employment_type, u.shift_timing, u.monthly_salary, u.city, u.state,
                b.name AS branch_name,
                COALESCE(
                  json_agg(json_build_object('id', r.id, 'slug', r.slug, 'name', r.name))
                  FILTER (WHERE r.id IS NOT NULL), '[]'
                ) AS roles
         FROM app_users u
         LEFT JOIN branches b ON b.id = u.branch_id
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
         WHERE ${where}
         GROUP BY u.id, b.name
         ORDER BY u.created_at ASC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      return {
        items: usersRes.rows,
        total: Number(countRes.rows[0].cnt),
        page,
        limit
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

const STAFF_CSV_HEADERS = [
  'username',
  'full_name',
  'mobile',
  'email',
  'role',
  'password',
  'is_active',
  'branch_code',
  'employee_code',
  'gender',
  'date_of_birth',
  'blood_group',
  'father_or_spouse_name',
  'marital_status',
  'aadhaar_number',
  'pan_number',
  'address',
  'city',
  'state',
  'pin_code',
  'designation',
  'department',
  'joining_date',
  'employment_type',
  'shift_timing',
  'monthly_salary',
  'bank_account_holder',
  'bank_name',
  'bank_account_number',
  'bank_ifsc',
  'emergency_contact_name',
  'emergency_contact_relation',
  'emergency_contact_phone',
  'qualifications',
  'experience_summary',
  'notes'
];

const StaffCsvRowSchema = z.object({
  mobile: optionalIndianMobileSchema,
  email: optionalEmailSchema,
  ...STAFF_BIODATA_SCHEMA_SHAPE
});

function extractCsvBiodataInput(raw: Record<string, string>) {
  const optVal = (keys: string[]) => {
    const v = pickCsvField(raw, keys);
    return v ? v : undefined;
  };
  const upperVal = (keys: string[]) => {
    const v = pickCsvField(raw, keys);
    return v ? v.toUpperCase() : undefined;
  };
  const enumVal = (keys: string[]) => {
    const v = pickCsvField(raw, keys);
    return v ? v.toLowerCase().replace(/[\s-]+/g, '_') : undefined;
  };

  const parsed = StaffCsvRowSchema.safeParse({
    mobile: optVal(['mobile', 'phone', 'mobile_number']),
    email: optVal(['email', 'email_address']),
    employeeCode: optVal(['employee_code', 'emp_code', 'emp_id', 'employee_id']),
    gender: enumVal(['gender']),
    dateOfBirth: optVal(['date_of_birth', 'dob', 'birth_date']),
    bloodGroup: upperVal(['blood_group', 'blood']),
    fatherOrSpouseName: optVal(['father_or_spouse_name', 'father_name', 'spouse_name', 'guardian_name']),
    maritalStatus: enumVal(['marital_status']),
    aadhaarNumber: optVal(['aadhaar_number', 'aadhaar', 'aadhar_number', 'aadhar']),
    panNumber: optVal(['pan_number', 'pan']),
    address: optVal(['address', 'residential_address']),
    city: optVal(['city', 'town']),
    state: optVal(['state']),
    pinCode: optVal(['pin_code', 'pincode', 'postal_code', 'zip']),
    designation: optVal(['designation', 'job_title', 'title']),
    department: optVal(['department', 'dept']),
    joiningDate: optVal(['joining_date', 'join_date', 'doj']),
    employmentType: enumVal(['employment_type', 'job_type']),
    shiftTiming: optVal(['shift_timing', 'shift']),
    monthlySalary: optVal(['monthly_salary', 'salary']),
    bankAccountHolder: optVal(['bank_account_holder', 'account_holder']),
    bankName: optVal(['bank_name']),
    bankAccountNumber: optVal(['bank_account_number', 'account_number']),
    bankIfsc: optVal(['bank_ifsc', 'ifsc', 'ifsc_code']),
    emergencyContactName: optVal(['emergency_contact_name', 'emergency_name']),
    emergencyContactRelation: optVal(['emergency_contact_relation', 'emergency_relation']),
    emergencyContactPhone: optVal(['emergency_contact_phone', 'emergency_phone', 'emergency_mobile']),
    qualifications: optVal(['qualifications', 'qualification', 'education']),
    experienceSummary: optVal(['experience_summary', 'experience']),
    notes: optVal(['notes', 'remarks', 'bio'])
  });

  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first?.path?.[0] ? `${String(first.path[0])}: ` : '';
    throw new Error(`${field}${first?.message || 'Invalid biodata field'}`);
  }
  return parsed.data;
}

staffRouter.get(
  '/users/import-template',
  requirePermission('staff:view', 'staff:manage'),
  (_req, res) => {
    const csv = buildCsv(STAFF_CSV_HEADERS, [
      [
        'cashier_rahul', 'Rahul Sharma', '9876543210', 'rahul@example.com', 'cashier', 'Staff@123', 'true', '',
        'EMP-001', 'male', '1997-04-12', 'B+', 'Suresh Sharma', 'single',
        '123456789012', 'ABCDE1234F', '24 MG Road', 'Bengaluru', 'Karnataka', '560001',
        'Billing Cashier', 'Billing & Counter', '2026-01-15', 'full_time', '10:00 AM - 07:00 PM', '18000',
        'Rahul Sharma', 'HDFC Bank', '50100123456789', 'HDFC0001234',
        'Suresh Sharma', 'Father', '9876543219', 'B.Com', '2 years POS counter', 'Primary billing counter'
      ],
      [
        'captain_amit', 'Amit Verma', '9876543211', '', 'captain', 'Staff@123', 'true', '',
        'EMP-002', 'male', '', 'O+', '', 'married',
        '', '', '', 'Jaipur', 'Rajasthan', '302001',
        'Senior Captain', 'Service & Floor', '2026-02-01', 'full_time', '12:00 PM - 11:00 PM', '22000',
        '', '', '', '',
        'Sunita Verma', 'Spouse', '9876543218', 'Hotel Management Diploma', '4 years dining floor', ''
      ],
      [
        'chef_priya', 'Priya Nair', '9876543212', '', 'kitchen', 'Staff@123', 'true', '',
        'EMP-003', 'female', '', '', '', '',
        '', '', '', '', '', '',
        'Sous Chef', 'Kitchen', '', 'full_time', '', '',
        '', '', '', '',
        '', '', '', '', '', ''
      ]
    ]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="staff-import-template.csv"');
    res.send(csv);
  }
);

staffRouter.get(
  '/users/export',
  requirePermission('staff:view', 'staff:manage'),
  async (req, res, next) => {
    try {
      const rows = await withReqTenant(req, async (client) => {
        const r = await client.query(
          `SELECT u.username, u.full_name, u.mobile, u.email, u.is_active,
                  u.employee_code, u.gender, TO_CHAR(u.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
                  u.blood_group, u.father_or_spouse_name, u.marital_status,
                  u.aadhaar_number, u.pan_number, u.address, u.city, u.state, u.pin_code,
                  u.designation, u.department, TO_CHAR(u.joining_date, 'YYYY-MM-DD') AS joining_date,
                  u.employment_type, u.shift_timing, u.monthly_salary,
                  u.bank_account_holder, u.bank_name, u.bank_account_number, u.bank_ifsc,
                  u.emergency_contact_name, u.emergency_contact_relation, u.emergency_contact_phone,
                  u.qualifications, u.experience_summary, u.notes,
                  b.code AS branch_code,
                  (
                    SELECT r2.slug
                    FROM user_roles ur2
                    JOIN roles r2 ON r2.id = ur2.role_id
                    WHERE ur2.user_id = u.id AND ur2.tenant_id = u.tenant_id
                    ORDER BY r2.created_at ASC
                    LIMIT 1
                  ) AS role_slug
           FROM app_users u
           LEFT JOIN branches b ON b.id = u.branch_id
           WHERE u.tenant_id = $1 AND u.user_scope = 'tenant_user' AND u.archived_at IS NULL
           ORDER BY u.created_at ASC`,
          [req.auth!.tenantId]
        );
        return r.rows;
      });

      // Never export passwords/hashes in CSV exports
      const csv = buildCsv(
        STAFF_CSV_HEADERS,
        rows.map((r) => [
          r.username,
          r.full_name,
          r.mobile ?? '',
          r.email ?? '',
          r.role_slug ?? 'cashier',
          '',
          r.is_active,
          r.branch_code ?? '',
          r.employee_code ?? '',
          r.gender ?? '',
          r.date_of_birth ?? '',
          r.blood_group ?? '',
          r.father_or_spouse_name ?? '',
          r.marital_status ?? '',
          r.aadhaar_number ?? '',
          r.pan_number ?? '',
          r.address ?? '',
          r.city ?? '',
          r.state ?? '',
          r.pin_code ?? '',
          r.designation ?? '',
          r.department ?? '',
          r.joining_date ?? '',
          r.employment_type ?? '',
          r.shift_timing ?? '',
          r.monthly_salary ?? '',
          r.bank_account_holder ?? '',
          r.bank_name ?? '',
          r.bank_account_number ?? '',
          r.bank_ifsc ?? '',
          r.emergency_contact_name ?? '',
          r.emergency_contact_relation ?? '',
          r.emergency_contact_phone ?? '',
          r.qualifications ?? '',
          r.experience_summary ?? '',
          r.notes ?? ''
        ])
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="staff-users.csv"');
      res.send(csv);
    } catch (err) {
      next(err);
    }
  }
);

staffRouter.post(
  '/users/import-csv',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  uploadCsv.single('file'),
  async (req, res, next) => {
    try {
      const csvText = extractCsvTextFromUpload(req.file, req.body?.csvText);
      const parsed = parseCsv(csvText);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        throw new BadRequestError('CSV must include a header row and at least one staff row');
      }
      if (parsed.rows.length > 100) {
        throw new BadRequestError('Maximum 100 staff accounts can be imported per CSV upload');
      }

      const updateExisting =
        String(req.query.updateExisting ?? req.body?.updateExisting ?? 'true').toLowerCase() !== 'false';

      const summary = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        const limit = req.auth!.subscription?.limits.users ?? 5;

        const ownerRes = await client.query<{ owner_user_id: string | null }>(
          `SELECT owner_user_id FROM tenants WHERE id = $1`,
          [tenantId]
        );
        const ownerUserId = ownerRes.rows[0]?.owner_user_id || null;

        const rolesRes = await client.query<{ id: string; slug: string; name: string }>(
          `SELECT id, slug, name FROM roles WHERE tenant_id = $1`,
          [tenantId]
        );
        const roleLookup = new Map<string, { id: string; slug: string }>();
        for (const r of rolesRes.rows) {
          roleLookup.set(r.slug.trim().toLowerCase(), { id: r.id, slug: r.slug });
          roleLookup.set(r.name.trim().toLowerCase(), { id: r.id, slug: r.slug });
        }

        const branchesRes = await client.query<{ id: string; code: string; name: string; is_default: boolean }>(
          `SELECT id, code, name, is_default FROM branches WHERE tenant_id = $1 AND archived_at IS NULL`,
          [tenantId]
        );
        const branchLookup = new Map<string, string>();
        let fallbackBranchId = req.auth!.branchId || null;
        for (const b of branchesRes.rows) {
          branchLookup.set(b.code.trim().toLowerCase(), b.id);
          branchLookup.set(b.name.trim().toLowerCase(), b.id);
          if (b.is_default || !fallbackBranchId) fallbackBranchId = b.id;
        }

        const usersRes = await client.query<{ id: string; username: string; is_active: boolean }>(
          `SELECT id, username, is_active FROM app_users WHERE tenant_id = $1 AND archived_at IS NULL`,
          [tenantId]
        );
        const existingByUsername = new Map<string, { id: string; isActive: boolean }>();
        let activeCount = 0;
        for (const u of usersRes.rows) {
          existingByUsername.set(u.username.trim().toLowerCase(), { id: u.id, isActive: u.is_active });
          if (u.is_active) activeCount++;
        }

        let created = 0;
        let updated = 0;
        let skipped = 0;
        const errors: Array<{ row: number; name: string; error: string }> = [];

        for (let idx = 0; idx < parsed.rows.length; idx++) {
          const rowNum = idx + 2;
          const raw = parsed.rows[idx];
          const usernameRaw = pickCsvField(raw, ['username', 'user_name', 'login']);
          const cleanUsername = usernameRaw.toLowerCase();
          const fullName = pickCsvField(raw, ['full_name', 'fullname', 'name', 'staff_name']);

          try {
            await runInSavepoint(client, 'csv_row', async () => {
              if (!cleanUsername || !/^[a-z0-9._-]+$/.test(cleanUsername) || cleanUsername.length < 3 || cleanUsername.length > 60) {
                throw new Error('Username must be 3-60 chars using letters, numbers, ., _, or -');
              }
              if (!fullName || fullName.length < 2 || fullName.length > 150) {
                throw new Error('Full name is required (2-150 chars)');
              }

              const roleStr = pickCsvField(raw, ['role', 'role_slug', 'role_name']);
              if (!roleStr) {
                throw new Error('Role is required (e.g. manager, cashier, captain, kitchen)');
              }
              const matchedRole = roleLookup.get(roleStr.toLowerCase());
              if (!matchedRole) {
                throw new Error(`Unknown role "${roleStr}"`);
              }

              const branchStr = pickCsvField(raw, ['branch_code', 'branch', 'branch_name']);
              let targetBranchId = fallbackBranchId;
              if (branchStr) {
                const foundBr = branchLookup.get(branchStr.toLowerCase());
                if (!foundBr) {
                  throw new Error(`Branch "${branchStr}" not found`);
                }
                targetBranchId = foundBr;
              }

              const isActive = parseBoolCsv(pickCsvField(raw, ['is_active', 'active', 'status']), true);
              const passwordRaw = pickCsvField(raw, ['password', 'pass']);
              const bio = extractCsvBiodataInput(raw);

              const existing = existingByUsername.get(cleanUsername);
              if (existing) {
                if (!updateExisting) {
                  skipped++;
                  return;
                }
                if (ownerUserId && existing.id === ownerUserId && !isActive) {
                  throw new Error('Cannot deactivate primary restaurant owner account');
                }
                if (!existing.isActive && isActive && activeCount >= limit) {
                  throw new Error(`Plan user limit reached (${limit} active staff)`);
                }
                if (passwordRaw && passwordRaw.length < cfg.auth.minPasswordLength) {
                  throw new Error(`Password must be at least ${cfg.auth.minPasswordLength} characters`);
                }

                const passwordHash = passwordRaw ? await bcrypt.hash(passwordRaw, 12) : null;
                await client.query(
                  `UPDATE app_users
                   SET full_name = $1,
                       mobile = COALESCE($2, mobile),
                       email = COALESCE($3, email),
                       branch_id = $4,
                       is_active = $5,
                       password_hash = COALESCE($6, password_hash),
                       employee_code = COALESCE($7, employee_code),
                       gender = COALESCE($8, gender),
                       date_of_birth = COALESCE($9, date_of_birth),
                       blood_group = COALESCE($10, blood_group),
                       father_or_spouse_name = COALESCE($11, father_or_spouse_name),
                       marital_status = COALESCE($12, marital_status),
                       aadhaar_number = COALESCE($13, aadhaar_number),
                       pan_number = COALESCE($14, pan_number),
                       address = COALESCE($15, address),
                       city = COALESCE($16, city),
                       state = COALESCE($17, state),
                       pin_code = COALESCE($18, pin_code),
                       designation = COALESCE($19, designation),
                       department = COALESCE($20, department),
                       joining_date = COALESCE($21, joining_date),
                       employment_type = COALESCE($22, employment_type),
                       shift_timing = COALESCE($23, shift_timing),
                       monthly_salary = COALESCE($24, monthly_salary),
                       bank_account_holder = COALESCE($25, bank_account_holder),
                       bank_name = COALESCE($26, bank_name),
                       bank_account_number = COALESCE($27, bank_account_number),
                       bank_ifsc = COALESCE($28, bank_ifsc),
                       emergency_contact_name = COALESCE($29, emergency_contact_name),
                       emergency_contact_relation = COALESCE($30, emergency_contact_relation),
                       emergency_contact_phone = COALESCE($31, emergency_contact_phone),
                       qualifications = COALESCE($32, qualifications),
                       experience_summary = COALESCE($33, experience_summary),
                       notes = COALESCE($34, notes)
                   WHERE id = $35 AND tenant_id = $36`,
                  [
                    fullName,
                    bio.mobile ?? null,
                    bio.email ?? null,
                    targetBranchId,
                    isActive,
                    passwordHash,
                    bio.employeeCode ?? null,
                    bio.gender ?? null,
                    bio.dateOfBirth ?? null,
                    bio.bloodGroup ?? null,
                    bio.fatherOrSpouseName ?? null,
                    bio.maritalStatus ?? null,
                    bio.aadhaarNumber ?? null,
                    bio.panNumber ?? null,
                    bio.address ?? null,
                    bio.city ?? null,
                    bio.state ?? null,
                    bio.pinCode ?? null,
                    bio.designation ?? null,
                    bio.department ?? null,
                    bio.joiningDate ?? null,
                    bio.employmentType ?? null,
                    bio.shiftTiming ?? null,
                    bio.monthlySalary ?? null,
                    bio.bankAccountHolder ?? null,
                    bio.bankName ?? null,
                    bio.bankAccountNumber ?? null,
                    bio.bankIfsc ?? null,
                    bio.emergencyContactName ?? null,
                    bio.emergencyContactRelation ?? null,
                    bio.emergencyContactPhone ?? null,
                    bio.qualifications ?? null,
                    bio.experienceSummary ?? null,
                    bio.notes ?? null,
                    existing.id,
                    tenantId
                  ]
                );

                await client.query(`DELETE FROM user_roles WHERE user_id = $1 AND tenant_id = $2`, [
                  existing.id,
                  tenantId
                ]);
                await client.query(
                  `INSERT INTO user_roles (tenant_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
                  [tenantId, existing.id, matchedRole.id, targetBranchId]
                );

                if (existing.isActive && !isActive) {
                  activeCount--;
                  await client.query(
                    `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
                    [existing.id]
                  );
                } else if (!existing.isActive && isActive) {
                  activeCount++;
                }
                existingByUsername.set(cleanUsername, { id: existing.id, isActive });
                updated++;
              } else {
                if (!passwordRaw || passwordRaw.length < cfg.auth.minPasswordLength) {
                  throw new Error(`Password (min ${cfg.auth.minPasswordLength} chars) is required for new staff`);
                }
                if (isActive && activeCount >= limit) {
                  throw new Error(`Plan user limit reached (${limit} active staff)`);
                }

                const passwordHash = await bcrypt.hash(passwordRaw, 12);
                const uRes = await client.query<{ id: string }>(
                  `INSERT INTO app_users (
                    tenant_id, branch_id, user_scope, username, full_name, mobile, email, password_hash, is_active,
                    employee_code, gender, date_of_birth, blood_group, father_or_spouse_name, marital_status,
                    aadhaar_number, pan_number, address, city, state, pin_code,
                    designation, department, joining_date, employment_type, shift_timing, monthly_salary,
                    bank_account_holder, bank_name, bank_account_number, bank_ifsc,
                    emergency_contact_name, emergency_contact_relation, emergency_contact_phone,
                    qualifications, experience_summary, notes
                  ) VALUES (
                    $1, $2, 'tenant_user', $3, $4, $5, $6, $7, $8,
                    $9, $10, $11, $12, $13, $14,
                    $15, $16, $17, $18, $19, $20,
                    $21, $22, $23, $24, $25, $26,
                    $27, $28, $29, $30,
                    $31, $32, $33,
                    $34, $35, $36
                  )
                  RETURNING id`,
                  [
                    tenantId,
                    targetBranchId,
                    cleanUsername,
                    fullName,
                    bio.mobile ?? null,
                    bio.email ?? null,
                    passwordHash,
                    isActive,
                    bio.employeeCode ?? null,
                    bio.gender ?? null,
                    bio.dateOfBirth ?? null,
                    bio.bloodGroup ?? null,
                    bio.fatherOrSpouseName ?? null,
                    bio.maritalStatus ?? null,
                    bio.aadhaarNumber ?? null,
                    bio.panNumber ?? null,
                    bio.address ?? null,
                    bio.city ?? null,
                    bio.state ?? null,
                    bio.pinCode ?? null,
                    bio.designation ?? null,
                    bio.department ?? null,
                    bio.joiningDate ?? null,
                    bio.employmentType ?? null,
                    bio.shiftTiming ?? null,
                    bio.monthlySalary ?? null,
                    bio.bankAccountHolder ?? null,
                    bio.bankName ?? null,
                    bio.bankAccountNumber ?? null,
                    bio.bankIfsc ?? null,
                    bio.emergencyContactName ?? null,
                    bio.emergencyContactRelation ?? null,
                    bio.emergencyContactPhone ?? null,
                    bio.qualifications ?? null,
                    bio.experienceSummary ?? null,
                    bio.notes ?? null
                  ]
                );
                const newId = uRes.rows[0].id;
                await client.query(
                  `INSERT INTO user_roles (tenant_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
                  [tenantId, newId, matchedRole.id, targetBranchId]
                );
                existingByUsername.set(cleanUsername, { id: newId, isActive });
                if (isActive) activeCount++;
                created++;
              }
            });
          } catch (rowErr) {
            errors.push({
              row: rowNum,
              name: usernameRaw || fullName || `Row ${rowNum}`,
              error: rowErr instanceof Error ? rowErr.message : 'Invalid row'
            });
          }
        }

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'STAFF_CSV_IMPORTED',
          entityType: 'app_user',
          summary: `Staff CSV import: ${created} created, ${updated} updated, ${skipped} skipped, ${errors.length} error(s)`,
          ipAddress: req.ip
        });

        return {
          totalRows: parsed.rows.length,
          created,
          updated,
          skipped,
          errors
        };
      });

      res.json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  }
);

const CreateStaffSchema = z.object({
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._-]+$/, 'Invalid username characters')
    .min(3)
    .max(60),
  fullName: z.string().trim().min(2).max(150),
  mobile: optionalIndianMobileSchema,
  email: optionalEmailSchema,
  password: z.string().min(cfg.auth.minPasswordLength).max(128),
  roleId: z.string().uuid(),
  branchId: z.string().uuid().optional().nullable(),
  isActive: z.boolean().optional().default(true),
  ...STAFF_BIODATA_SCHEMA_SHAPE
});

staffRouter.get('/users/:id', requirePermission('staff:view', 'staff:manage'), async (req, res, next) => {
  try {
    const data = await withReqTenant(req, async (client) => {
      const tenantId = req.auth!.tenantId!;
      const userId = String(req.params.id);

      const userRes = await client.query(
        `SELECT ${STAFF_DETAIL_SELECT_COLS},
                b.name AS branch_name,
                COALESCE(
                  json_agg(json_build_object('id', r.id, 'slug', r.slug, 'name', r.name))
                  FILTER (WHERE r.id IS NOT NULL), '[]'
                ) AS roles
         FROM app_users u
         LEFT JOIN branches b ON b.id = u.branch_id
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
         WHERE u.id = $1 AND u.tenant_id = $2 AND u.user_scope = 'tenant_user' AND u.archived_at IS NULL
         GROUP BY u.id, b.name`,
        [userId, tenantId]
      );
      const staffUser = userRes.rows[0];
      if (!staffUser) throw new NotFoundError('Staff user not found');

      const [restRes, ordStatsRes, payStatsRes, kotStatsRes, allOrdCountRes, actCountRes] =
        await Promise.all([
          client.query(
            `SELECT t.name, t.display_name, rs.address, rs.city, rs.state, rs.pin_code, rs.phone, rs.logo_url
             FROM tenants t
             LEFT JOIN restaurant_settings rs ON rs.tenant_id = t.id
             WHERE t.id = $1`,
            [tenantId]
          ),
          client.query(
            `SELECT COUNT(*)::int AS orders_created_count,
                    COALESCE(SUM(grand_total), 0)::numeric(12,2) AS orders_sales_total
             FROM orders
             WHERE tenant_id = $1 AND created_by_user_id = $2 AND status <> 'cancelled'`,
            [tenantId, userId]
          ),
          client.query(
            `SELECT COUNT(*)::int AS payments_collected_count,
                    COALESCE(SUM(amount), 0)::numeric(12,2) AS payments_collected_total
             FROM payments
             WHERE tenant_id = $1 AND received_by_user_id = $2 AND status = 'completed'`,
            [tenantId, userId]
          ),
          client.query(
            `SELECT COUNT(*)::int AS kots_created_count
             FROM kot_tickets
             WHERE tenant_id = $1 AND created_by_user_id = $2 AND status <> 'cancelled'`,
            [tenantId, userId]
          ),
          client.query(
            `SELECT COUNT(*)::int AS all_orders_count
             FROM orders
             WHERE tenant_id = $1 AND created_by_user_id = $2`,
            [tenantId, userId]
          ),
          client.query(
            `SELECT COUNT(*)::int AS activity_logs_count
             FROM audit_logs
             WHERE tenant_id = $1
               AND (actor_user_id = $2 OR (entity_type = 'app_user' AND entity_id = $2))`,
            [tenantId, userId]
          )
        ]);

      return {
        ...staffUser,
        restaurant: restRes.rows[0] || null,
        summary: {
          ordersCreatedCount: Number(ordStatsRes.rows[0]?.orders_created_count || 0),
          allOrdersCount: Number(allOrdCountRes.rows[0]?.all_orders_count || 0),
          ordersSalesTotal: Number(ordStatsRes.rows[0]?.orders_sales_total || 0),
          paymentsCollectedCount: Number(payStatsRes.rows[0]?.payments_collected_count || 0),
          paymentsCollectedTotal: Number(payStatsRes.rows[0]?.payments_collected_total || 0),
          kotsCreatedCount: Number(kotStatsRes.rows[0]?.kots_created_count || 0),
          activityLogsCount: Number(actCountRes.rows[0]?.activity_logs_count || 0)
        }
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

staffRouter.get('/users/:id/activity', requirePermission('staff:view', 'staff:manage'), async (req, res, next) => {
  try {
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>, 25);
    const action = typeof req.query.action === 'string' && req.query.action.trim() ? req.query.action.trim() : undefined;
    const entityType =
      typeof req.query.entityType === 'string' && req.query.entityType.trim()
        ? req.query.entityType.trim()
        : undefined;
    const from =
      typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from.trim())
        ? req.query.from.trim()
        : undefined;
    const to =
      typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to.trim())
        ? req.query.to.trim()
        : undefined;

    const data = await withReqTenant(req, async (client) => {
      const tenantId = req.auth!.tenantId!;
      const userId = String(req.params.id);

      const exists = await client.query<{ id: string }>(
        `SELECT id FROM app_users WHERE id = $1 AND tenant_id = $2 AND user_scope = 'tenant_user' AND archived_at IS NULL`,
        [userId, tenantId]
      );
      if (!exists.rows[0]) throw new NotFoundError('Staff user not found');

      const baseWhere = `tenant_id = $1 AND (actor_user_id = $2 OR (entity_type = 'app_user' AND entity_id = $2))`;
      const params: unknown[] = [tenantId, userId];
      let where = baseWhere;

      if (action) {
        params.push(action);
        where += ` AND action = $${params.length}`;
      }
      if (entityType) {
        params.push(entityType);
        where += ` AND entity_type = $${params.length}`;
      }
      if (from) {
        params.push(from);
        where += ` AND (created_at AT TIME ZONE 'Asia/Kolkata')::date >= $${params.length}::date`;
      }
      if (to) {
        params.push(to);
        where += ` AND (created_at AT TIME ZONE 'Asia/Kolkata')::date <= $${params.length}::date`;
      }
      if (search) {
        params.push(`%${search}%`);
        where += ` AND (summary ILIKE $${params.length} OR action ILIKE $${params.length} OR entity_type ILIKE $${params.length})`;
      }

      const [countRes, facetsRes] = await Promise.all([
        client.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM audit_logs WHERE ${where}`, params),
        client.query<{ actions: string[]; entity_types: string[] }>(
          `SELECT COALESCE(array_agg(DISTINCT action ORDER BY action), '{}') AS actions,
                  COALESCE(array_agg(DISTINCT entity_type ORDER BY entity_type), '{}') AS entity_types
           FROM audit_logs
           WHERE ${baseWhere}`,
          [tenantId, userId]
        )
      ]);

      params.push(limit, offset);
      const listRes = await client.query(
        `SELECT id, action, entity_type, entity_id, summary, metadata, created_at
         FROM audit_logs
         WHERE ${where}
         ORDER BY created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      return {
        items: listRes.rows,
        total: Number(countRes.rows[0]?.cnt || 0),
        page,
        limit,
        availableActions: facetsRes.rows[0]?.actions || [],
        availableEntityTypes: facetsRes.rows[0]?.entity_types || []
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

staffRouter.get('/users/:id/orders', requirePermission('staff:view', 'staff:manage'), async (req, res, next) => {
  try {
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>, 25);
    const orderType =
      typeof req.query.orderType === 'string' && req.query.orderType.trim()
        ? req.query.orderType.trim()
        : undefined;
    const status =
      typeof req.query.status === 'string' && req.query.status.trim() ? req.query.status.trim() : undefined;
    const from =
      typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from.trim())
        ? req.query.from.trim()
        : undefined;
    const to =
      typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to.trim())
        ? req.query.to.trim()
        : undefined;

    const data = await withReqTenant(req, async (client) => {
      const tenantId = req.auth!.tenantId!;
      const userId = String(req.params.id);

      const exists = await client.query<{ id: string }>(
        `SELECT id FROM app_users WHERE id = $1 AND tenant_id = $2 AND user_scope = 'tenant_user' AND archived_at IS NULL`,
        [userId, tenantId]
      );
      if (!exists.rows[0]) throw new NotFoundError('Staff user not found');

      const params: unknown[] = [tenantId, userId];
      let where = `o.tenant_id = $1 AND o.created_by_user_id = $2`;
      if (orderType) {
        params.push(orderType);
        where += ` AND o.order_type = $${params.length}`;
      }
      if (status) {
        params.push(status);
        where += ` AND o.status = $${params.length}`;
      }
      if (from) {
        params.push(from);
        where += ` AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date >= $${params.length}::date`;
      }
      if (to) {
        params.push(to);
        where += ` AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date <= $${params.length}::date`;
      }
      if (search) {
        params.push(`%${search}%`);
        where += ` AND (o.order_number ILIKE $${params.length} OR COALESCE(dt.table_number, '') ILIKE $${params.length} OR COALESCE(o.customer_name, '') ILIKE $${params.length})`;
      }

      const countRes = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt
         FROM orders o
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         WHERE ${where}`,
        params
      );

      params.push(limit, offset);
      const listRes = await client.query(
        `SELECT o.id, o.order_number, o.order_type, o.status, o.grand_total, o.due_amount,
                o.is_payment_held, o.created_at, o.customer_name, dt.table_number
         FROM orders o
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         WHERE ${where}
         ORDER BY o.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      return {
        items: listRes.rows,
        total: Number(countRes.rows[0]?.cnt || 0),
        page,
        limit
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

staffRouter.get('/users/:id/payments', requirePermission('staff:view', 'staff:manage'), async (req, res, next) => {
  try {
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>, 25);
    const paymentMethod =
      typeof req.query.paymentMethod === 'string' && req.query.paymentMethod.trim()
        ? req.query.paymentMethod.trim()
        : undefined;
    const from =
      typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from.trim())
        ? req.query.from.trim()
        : undefined;
    const to =
      typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to.trim())
        ? req.query.to.trim()
        : undefined;

    const data = await withReqTenant(req, async (client) => {
      const tenantId = req.auth!.tenantId!;
      const userId = String(req.params.id);

      const exists = await client.query<{ id: string }>(
        `SELECT id FROM app_users WHERE id = $1 AND tenant_id = $2 AND user_scope = 'tenant_user' AND archived_at IS NULL`,
        [userId, tenantId]
      );
      if (!exists.rows[0]) throw new NotFoundError('Staff user not found');

      const params: unknown[] = [tenantId, userId];
      let where = `p.tenant_id = $1 AND p.received_by_user_id = $2`;
      if (paymentMethod) {
        params.push(paymentMethod);
        where += ` AND p.payment_method = $${params.length}`;
      }
      if (from) {
        params.push(from);
        where += ` AND (p.paid_at AT TIME ZONE 'Asia/Kolkata')::date >= $${params.length}::date`;
      }
      if (to) {
        params.push(to);
        where += ` AND (p.paid_at AT TIME ZONE 'Asia/Kolkata')::date <= $${params.length}::date`;
      }
      if (search) {
        params.push(`%${search}%`);
        where += ` AND (inv.invoice_number ILIKE $${params.length} OR o.order_number ILIKE $${params.length} OR COALESCE(p.reference_number, '') ILIKE $${params.length})`;
      }

      const countRes = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt
         FROM payments p
         JOIN orders o ON o.id = p.order_id
         JOIN invoices inv ON inv.id = p.invoice_id
         WHERE ${where}`,
        params
      );

      params.push(limit, offset);
      const listRes = await client.query(
        `SELECT p.id, p.invoice_id, p.order_id, p.payment_method, p.amount, p.reference_number,
                p.status, p.paid_at, o.order_number, inv.invoice_number
         FROM payments p
         JOIN orders o ON o.id = p.order_id
         JOIN invoices inv ON inv.id = p.invoice_id
         WHERE ${where}
         ORDER BY p.paid_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      return {
        items: listRes.rows,
        total: Number(countRes.rows[0]?.cnt || 0),
        page,
        limit
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

staffRouter.post(
  '/users',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  validateBody(CreateStaffSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const cleanUsername = b.username.toLowerCase();
      const passwordHash = await bcrypt.hash(b.password, 12);

      const user = await withReqTenant(req, async (client) => {
        const countRes = await client.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM app_users WHERE tenant_id = $1 AND is_active = TRUE AND archived_at IS NULL`,
          [req.auth!.tenantId]
        );
        const activeCount = Number(countRes.rows[0].cnt);
        const limit = req.auth!.subscription?.limits.users ?? 5;
        if (b.isActive !== false && activeCount >= limit) {
          throw new ForbiddenError(
            `Plan user limit reached (${limit} active staff). Upgrade your plan to add more staff.`,
            'PLAN_LIMIT_REACHED'
          );
        }

        const existing = await client.query(
          `SELECT id FROM app_users WHERE tenant_id = $1 AND LOWER(username) = $2 AND archived_at IS NULL`,
          [req.auth!.tenantId, cleanUsername]
        );
        if (existing.rowCount && existing.rowCount > 0) {
          throw new ConflictError(`Username "${cleanUsername}" already exists in this restaurant`);
        }

        const roleRes = await client.query<{ id: string; slug: string }>(
          `SELECT id, slug FROM roles WHERE id = $1 AND tenant_id = $2`,
          [b.roleId, req.auth!.tenantId]
        );
        if (!roleRes.rows[0]) {
          throw new BadRequestError('Invalid role selected');
        }

        let branchId = b.branchId || req.auth!.branchId;
        if (b.branchId) {
          const validBranch = await client.query<{ id: string }>(
            `SELECT id FROM branches WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
            [b.branchId, req.auth!.tenantId]
          );
          if (!validBranch.rows[0]) {
            throw new BadRequestError('Invalid branch selected');
          }
        }
        if (!branchId) {
          const br = await client.query<{ id: string }>(
            `SELECT id FROM branches WHERE tenant_id = $1 AND archived_at IS NULL ORDER BY is_default DESC LIMIT 1`,
            [req.auth!.tenantId]
          );
          branchId = br.rows[0]?.id ?? null;
        }

        const uRes = await client.query(
          `INSERT INTO app_users (
            tenant_id, branch_id, user_scope, username, full_name, mobile, email, password_hash, is_active,
            employee_code, gender, date_of_birth, blood_group, father_or_spouse_name, marital_status,
            aadhaar_number, pan_number, address, city, state, pin_code,
            designation, department, joining_date, employment_type, shift_timing, monthly_salary,
            bank_account_holder, bank_account_number, bank_ifsc, bank_name,
            emergency_contact_name, emergency_contact_phone, emergency_contact_relation,
            qualifications, experience_summary, notes
          ) VALUES (
            $1, $2, 'tenant_user', $3, $4, $5, $6, $7, $8,
            $9, $10, $11, $12, $13, $14,
            $15, $16, $17, $18, $19, $20,
            $21, $22, $23, $24, $25, $26,
            $27, $28, $29, $30,
            $31, $32, $33,
            $34, $35, $36
          )
          RETURNING ${STAFF_DETAIL_SELECT_COLS.replace(/u\./g, '')}`,
          [
            req.auth!.tenantId,
            branchId,
            cleanUsername,
            b.fullName,
            b.mobile ?? null,
            b.email || null,
            passwordHash,
            b.isActive,
            b.employeeCode ?? null,
            b.gender ?? null,
            b.dateOfBirth ?? null,
            b.bloodGroup ?? null,
            b.fatherOrSpouseName ?? null,
            b.maritalStatus ?? null,
            b.aadhaarNumber ?? null,
            b.panNumber ?? null,
            b.address ?? null,
            b.city ?? null,
            b.state ?? null,
            b.pinCode ?? null,
            b.designation ?? null,
            b.department ?? null,
            b.joiningDate ?? null,
            b.employmentType ?? null,
            b.shiftTiming ?? null,
            b.monthlySalary ?? null,
            b.bankAccountHolder ?? null,
            b.bankAccountNumber ?? null,
            b.bankIfsc ?? null,
            b.bankName ?? null,
            b.emergencyContactName ?? null,
            b.emergencyContactPhone ?? null,
            b.emergencyContactRelation ?? null,
            b.qualifications ?? null,
            b.experienceSummary ?? null,
            b.notes ?? null
          ]
        );

        await client.query(
          `INSERT INTO user_roles (tenant_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
          [req.auth!.tenantId, uRes.rows[0].id, b.roleId, branchId]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'STAFF_CREATED',
          entityType: 'app_user',
          entityId: uRes.rows[0].id,
          summary: `Created staff account "${cleanUsername}" (${roleRes.rows[0].slug})`,
          ipAddress: req.ip
        });

        return uRes.rows[0];
      });

      res.status(201).json({ success: true, data: user });
    } catch (err) {
      next(err);
    }
  }
);

const UpdateStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  mobile: optionalIndianMobileSchema,
  email: optionalEmailSchema,
  branchId: z.string().uuid().optional().nullable(),
  roleId: z.string().uuid().optional(),
  isActive: z.boolean().optional(),
  ...STAFF_BIODATA_SCHEMA_SHAPE
});

staffRouter.patch(
  '/users/:id',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  validateBody(UpdateStaffSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const pick = <T,>(key: string, currentVal: T): T =>
        Object.prototype.hasOwnProperty.call(b, key) ? (b[key] as T) : currentVal;

      const updated = await withReqTenant(req, async (client) => {
        const targetRes = await client.query<Record<string, any>>(
          `SELECT ${STAFF_DETAIL_SELECT_COLS.replace(/u\./g, '')}
           FROM app_users WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        const cur = targetRes.rows[0];
        if (!cur) throw new NotFoundError('Staff user not found');

        if (b.isActive === false) {
          // Ensure we do not deactivate the tenant owner or last active owner
          const ownerCheck = await client.query<{ owner_user_id: string }>(
            `SELECT owner_user_id FROM tenants WHERE id = $1`,
            [req.auth!.tenantId]
          );
          if (ownerCheck.rows[0]?.owner_user_id === req.params.id) {
            throw new BadRequestError('Cannot deactivate the primary restaurant owner account');
          }
        }

        if (!cur.is_active && b.isActive === true) {
          const countRes = await client.query<{ cnt: string }>(
            `SELECT COUNT(*)::text AS cnt FROM app_users WHERE tenant_id = $1 AND is_active = TRUE AND archived_at IS NULL`,
            [req.auth!.tenantId]
          );
          const activeCount = Number(countRes.rows[0].cnt);
          const limit = req.auth!.subscription?.limits.users ?? 5;
          if (activeCount >= limit) {
            throw new ForbiddenError(
              `Plan user limit reached (${limit} active staff). Upgrade your plan to activate more staff.`,
              'PLAN_LIMIT_REACHED'
            );
          }
        }

        if (b.branchId) {
          const validBranch = await client.query<{ id: string }>(
            `SELECT id FROM branches WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
            [b.branchId, req.auth!.tenantId]
          );
          if (!validBranch.rows[0]) {
            throw new BadRequestError('Invalid branch selected');
          }
        }

        const r = await client.query(
          `UPDATE app_users
           SET full_name = $1,
               mobile = $2,
               email = $3,
               branch_id = $4,
               is_active = $5,
               employee_code = $6,
               gender = $7,
               date_of_birth = $8,
               blood_group = $9,
               father_or_spouse_name = $10,
               marital_status = $11,
               aadhaar_number = $12,
               pan_number = $13,
               address = $14,
               city = $15,
               state = $16,
               pin_code = $17,
               designation = $18,
               department = $19,
               joining_date = $20,
               employment_type = $21,
               shift_timing = $22,
               monthly_salary = $23,
               bank_account_holder = $24,
               bank_account_number = $25,
               bank_ifsc = $26,
               bank_name = $27,
               emergency_contact_name = $28,
               emergency_contact_phone = $29,
               emergency_contact_relation = $30,
               qualifications = $31,
               experience_summary = $32,
               notes = $33
           WHERE id = $34 AND tenant_id = $35
           RETURNING ${STAFF_DETAIL_SELECT_COLS.replace(/u\./g, '')}`,
          [
            pick('fullName', cur.full_name),
            pick('mobile', cur.mobile),
            pick('email', cur.email),
            pick('branchId', cur.branch_id),
            pick('isActive', cur.is_active),
            pick('employeeCode', cur.employee_code),
            pick('gender', cur.gender),
            pick('dateOfBirth', cur.date_of_birth),
            pick('bloodGroup', cur.blood_group),
            pick('fatherOrSpouseName', cur.father_or_spouse_name),
            pick('maritalStatus', cur.marital_status),
            pick('aadhaarNumber', cur.aadhaar_number),
            pick('panNumber', cur.pan_number),
            pick('address', cur.address),
            pick('city', cur.city),
            pick('state', cur.state),
            pick('pinCode', cur.pin_code),
            pick('designation', cur.designation),
            pick('department', cur.department),
            pick('joiningDate', cur.joining_date),
            pick('employmentType', cur.employment_type),
            pick('shiftTiming', cur.shift_timing),
            pick('monthlySalary', cur.monthly_salary),
            pick('bankAccountHolder', cur.bank_account_holder),
            pick('bankAccountNumber', cur.bank_account_number),
            pick('bankIfsc', cur.bank_ifsc),
            pick('bankName', cur.bank_name),
            pick('emergencyContactName', cur.emergency_contact_name),
            pick('emergencyContactPhone', cur.emergency_contact_phone),
            pick('emergencyContactRelation', cur.emergency_contact_relation),
            pick('qualifications', cur.qualifications),
            pick('experienceSummary', cur.experience_summary),
            pick('notes', cur.notes),
            req.params.id,
            req.auth!.tenantId
          ]
        );

        if (b.roleId) {
          const roleRes = await client.query(`SELECT id FROM roles WHERE id = $1 AND tenant_id = $2`, [
            b.roleId,
            req.auth!.tenantId
          ]);
          if (!roleRes.rows[0]) throw new BadRequestError('Invalid role selected');
          await client.query(`DELETE FROM user_roles WHERE user_id = $1 AND tenant_id = $2`, [
            req.params.id,
            req.auth!.tenantId
          ]);
          await client.query(
            `INSERT INTO user_roles (tenant_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
            [req.auth!.tenantId, req.params.id, b.roleId, r.rows[0].branch_id]
          );
        }

        if (b.isActive === false) {
          await client.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [
            req.params.id
          ]);
        }

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'STAFF_UPDATED',
          entityType: 'app_user',
          entityId: String(req.params.id),
          summary: `Updated staff account "${cur.username}"`,
          ipAddress: req.ip
        });

        return r.rows[0];
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

staffRouter.post(
  '/users/:id/photo',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  uploadPhoto.single('photo'),
  async (req, res, next) => {
    try {
      if (!req.file) throw new BadRequestError('Profile photo image file is required (field: photo)');
      const stored = await storeUploadedImage({
        tenantId: req.auth!.tenantId!,
        entityType: 'staff_photo',
        file: req.file,
        maxSizeMb: cfg.uploads.maxImageSizeMb
      });

      const updated = await withReqTenant(req, async (client) => {
        const exist = await client.query<{ id: string; username: string }>(
          `SELECT id, username FROM app_users WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!exist.rows[0]) throw new NotFoundError('Staff user not found');

        await client.query(
          `INSERT INTO file_uploads (
            id, tenant_id, uploaded_by_user_id, storage_provider, storage_bucket,
            storage_path, public_url, original_filename, mime_type, size_bytes, entity_type, entity_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'staff_photo', $11)`,
          [
            stored.fileId,
            req.auth!.tenantId,
            req.auth!.userId,
            stored.storageProvider,
            stored.storageBucket,
            stored.storagePath,
            stored.publicUrl,
            req.file!.originalname,
            req.file!.mimetype,
            req.file!.size,
            req.params.id
          ]
        );

        const r = await client.query(
          `UPDATE app_users SET photo_file_id = $1, photo_url = $2 WHERE id = $3 AND tenant_id = $4
           RETURNING id, photo_url`,
          [stored.fileId, stored.publicUrl, req.params.id, req.auth!.tenantId]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'STAFF_PHOTO_UPDATED',
          entityType: 'app_user',
          entityId: String(req.params.id),
          summary: `Updated profile photo for "${exist.rows[0].username}"`,
          ipAddress: req.ip
        });

        return r.rows[0];
      });

      res.status(201).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

staffRouter.delete(
  '/users/:id/photo',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  async (req, res, next) => {
    try {
      const updated = await withReqTenant(req, async (client) => {
        const exist = await client.query<{ id: string; username: string }>(
          `SELECT id, username FROM app_users WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!exist.rows[0]) throw new NotFoundError('Staff user not found');

        const r = await client.query(
          `UPDATE app_users SET photo_file_id = NULL, photo_url = NULL WHERE id = $1 AND tenant_id = $2
           RETURNING id, photo_url`,
          [req.params.id, req.auth!.tenantId]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'STAFF_PHOTO_REMOVED',
          entityType: 'app_user',
          entityId: String(req.params.id),
          summary: `Removed profile photo for "${exist.rows[0].username}"`,
          ipAddress: req.ip
        });

        return r.rows[0];
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

const ResetStaffPasswordSchema = z.object({
  newPassword: z.string().min(cfg.auth.minPasswordLength).max(128),
  mustChangePassword: z.boolean().optional().default(true)
});

staffRouter.post(
  '/users/:id/reset-password',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  validateBody(ResetStaffPasswordSchema),
  async (req, res, next) => {
    try {
      const hash = await bcrypt.hash(req.body.newPassword, 12);
      await withReqTenant(req, async (client) => {
        const uRes = await client.query<{ id: string; username: string }>(
          `SELECT id, username FROM app_users WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!uRes.rows[0]) throw new NotFoundError('Staff user not found');

        await client.query(
          `UPDATE app_users
           SET password_hash = $1, must_change_password = $2, failed_login_attempts = 0, locked_until = NULL
           WHERE id = $3 AND tenant_id = $4`,
          [hash, req.body.mustChangePassword, req.params.id, req.auth!.tenantId]
        );
        await client.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [
          req.params.id
        ]);

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'STAFF_PASSWORD_RESET',
          entityType: 'app_user',
          entityId: String(req.params.id),
          summary: `Reset password for staff user "${uRes.rows[0].username}"`,
          ipAddress: req.ip
        });
      });
      res.json({ success: true, data: { reset: true } });
    } catch (err) {
      next(err);
    }
  }
);

// Roles & Configurable Permissions
staffRouter.get('/roles', requirePermission('staff:view', 'staff:manage'), async (req, res, next) => {
  try {
    const data = await withReqTenant(req, async (client) => {
      const rolesRes = await client.query(
        `SELECT r.id, r.name, r.slug, r.description, r.is_system, r.max_discount_percent, r.max_discount_amount,
                COALESCE(array_agg(p.code ORDER BY p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permissions
         FROM roles r
         LEFT JOIN role_permissions rp ON rp.role_id = r.id
         LEFT JOIN permissions p ON p.id = rp.permission_id
         WHERE r.tenant_id = $1
         GROUP BY r.id
         ORDER BY r.created_at ASC`,
        [req.auth!.tenantId]
      );
      const permsRes = await client.query(
        `SELECT id, code, module, name, description FROM permissions ORDER BY module ASC, code ASC`
      );
      const branchesRes = await client.query(
        `SELECT id, name, code, is_default, is_active
         FROM branches
         WHERE tenant_id = $1 AND archived_at IS NULL
         ORDER BY is_default DESC, name ASC`,
        [req.auth!.tenantId]
      );
      return {
        roles: rolesRes.rows,
        allPermissions: permsRes.rows,
        branches: branchesRes.rows
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

const CreateRoleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  maxDiscountPercent: z.coerce.number().min(0).max(100).default(0),
  maxDiscountAmount: z.coerce.number().min(0).optional().nullable(),
  permissionCodes: z.array(z.string()).min(1)
});

staffRouter.post(
  '/roles',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  validateBody(CreateRoleSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const slug = b.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');

      const role = await withReqTenant(req, async (client) => {
        const rRes = await client.query(
          `INSERT INTO roles (tenant_id, name, slug, description, is_system, max_discount_percent, max_discount_amount)
           VALUES ($1, $2, $3, $4, FALSE, $5, $6) RETURNING *`,
          [req.auth!.tenantId, b.name, slug, b.description ?? null, b.maxDiscountPercent, b.maxDiscountAmount ?? null]
        );
        const roleId = rRes.rows[0].id;

        await client.query(
          `INSERT INTO role_permissions (role_id, permission_id)
           SELECT $1, id FROM permissions WHERE code = ANY($2::text[])`,
          [roleId, b.permissionCodes]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ROLE_CREATED',
          entityType: 'role',
          entityId: roleId,
          summary: `Created custom role "${b.name}"`,
          ipAddress: req.ip
        });

        return rRes.rows[0];
      });
      res.status(201).json({ success: true, data: role });
    } catch (err) {
      next(err);
    }
  }
);

staffRouter.patch(
  '/roles/:id',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  validateBody(CreateRoleSchema.partial()),
  async (req, res, next) => {
    try {
      const b = req.body;
      const updated = await withReqTenant(req, async (client) => {
        const existing = await client.query<{ id: string; slug: string; name: string }>(
          `SELECT id, slug, name FROM roles WHERE id = $1 AND tenant_id = $2`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!existing.rows[0]) throw new NotFoundError('Role not found');

        const rRes = await client.query(
          `UPDATE roles
           SET name = COALESCE($1, name),
               description = COALESCE($2, description),
               max_discount_percent = COALESCE($3, max_discount_percent),
               max_discount_amount = $4
           WHERE id = $5 AND tenant_id = $6 RETURNING *`,
          [
            b.name ?? null,
            b.description ?? null,
            b.maxDiscountPercent ?? null,
            b.maxDiscountAmount === undefined ? null : b.maxDiscountAmount,
            req.params.id,
            req.auth!.tenantId
          ]
        );

        if (b.permissionCodes) {
          if (existing.rows[0].slug === 'owner') {
            throw new BadRequestError('Owner role always retains full permissions');
          }
          await client.query(`DELETE FROM role_permissions WHERE role_id = $1`, [req.params.id]);
          await client.query(
            `INSERT INTO role_permissions (role_id, permission_id)
             SELECT $1, id FROM permissions WHERE code = ANY($2::text[])`,
            [req.params.id, b.permissionCodes]
          );
        }

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ROLE_UPDATED',
          entityType: 'role',
          entityId: String(req.params.id),
          summary: `Updated permissions/limits for role "${rRes.rows[0].name}"`,
          ipAddress: req.ip
        });

        return rRes.rows[0];
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);
