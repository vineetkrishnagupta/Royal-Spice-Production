-- Migration 011: Staff Profile Photo & Complete Optional Employee Biodata Fields

-- Expand file_uploads entity_type check constraint to allow staff_photo
DO $$
DECLARE
  con_name TEXT;
BEGIN
  SELECT c.conname INTO con_name
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  WHERE t.relname = 'file_uploads'
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%entity_type%';

  IF con_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE file_uploads DROP CONSTRAINT %I', con_name);
  END IF;
END $$;

ALTER TABLE file_uploads
  ADD CONSTRAINT file_uploads_entity_type_check
  CHECK (entity_type IN ('logo', 'menu_item', 'staff_photo', 'other'));

-- Extended optional biodata & employment columns on app_users
ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS photo_file_id UUID REFERENCES file_uploads(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS photo_url TEXT,
  ADD COLUMN IF NOT EXISTS employee_code VARCHAR(40),
  ADD COLUMN IF NOT EXISTS gender VARCHAR(30),
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS blood_group VARCHAR(15),
  ADD COLUMN IF NOT EXISTS father_or_spouse_name VARCHAR(150),
  ADD COLUMN IF NOT EXISTS marital_status VARCHAR(30),
  ADD COLUMN IF NOT EXISTS aadhaar_number VARCHAR(20),
  ADD COLUMN IF NOT EXISTS pan_number VARCHAR(20),
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS city VARCHAR(100),
  ADD COLUMN IF NOT EXISTS state VARCHAR(100),
  ADD COLUMN IF NOT EXISTS pin_code VARCHAR(15),
  ADD COLUMN IF NOT EXISTS designation VARCHAR(100),
  ADD COLUMN IF NOT EXISTS department VARCHAR(100),
  ADD COLUMN IF NOT EXISTS joining_date DATE,
  ADD COLUMN IF NOT EXISTS employment_type VARCHAR(30),
  ADD COLUMN IF NOT EXISTS shift_timing VARCHAR(100),
  ADD COLUMN IF NOT EXISTS monthly_salary NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS bank_account_holder VARCHAR(150),
  ADD COLUMN IF NOT EXISTS bank_account_number VARCHAR(40),
  ADD COLUMN IF NOT EXISTS bank_ifsc VARCHAR(20),
  ADD COLUMN IF NOT EXISTS bank_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS emergency_contact_name VARCHAR(150),
  ADD COLUMN IF NOT EXISTS emergency_contact_phone VARCHAR(25),
  ADD COLUMN IF NOT EXISTS emergency_contact_relation VARCHAR(60),
  ADD COLUMN IF NOT EXISTS qualifications VARCHAR(250),
  ADD COLUMN IF NOT EXISTS experience_summary VARCHAR(250),
  ADD COLUMN IF NOT EXISTS notes TEXT;
