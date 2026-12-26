export interface CsvColumnOption {
  value: string;
  label: string;
}

export interface CsvTargetColumn {
  key: string;
  label: string;
  required?: boolean;
  defaultValue?: string;
  placeholder?: string;
  group?: 'core' | 'extra';
  aliases?: string[];
  options?: CsvColumnOption[];
}

export const MENU_CSV_COLUMNS: CsvTargetColumn[] = [
  {
    key: 'name',
    label: 'Item Name',
    required: true,
    placeholder: 'e.g. Paneer Tikka',
    aliases: ['item_name', 'item', 'dish', 'dish_name', 'product', 'product_name', 'title', 'menu_item', 'food_name']
  },
  {
    key: 'category',
    label: 'Category',
    required: true,
    defaultValue: 'General',
    placeholder: 'e.g. Starters',
    aliases: ['category_name', 'cat', 'group', 'menu_category', 'section', 'course']
  },
  {
    key: 'price',
    label: 'Price',
    required: true,
    placeholder: 'e.g. 240',
    aliases: ['base_price', 'rate', 'mrp', 'amount', 'selling_price', 'unit_price', 'cost', 'menu_price']
  },
  {
    key: 'food_type',
    label: 'Food Type',
    defaultValue: 'veg',
    options: [
      { value: 'veg', label: 'Veg (veg)' },
      { value: 'non_veg', label: 'Non-Veg (non_veg)' },
      { value: 'egg', label: 'Egg (egg)' }
    ],
    aliases: ['type', 'veg_nonveg', 'veg_type', 'diet', 'dietary', 'foodtype', 'category_type']
  },
  {
    key: 'gst_percent',
    label: 'GST %',
    defaultValue: '5',
    placeholder: '0 / 5 / 12 / 18',
    aliases: ['gst', 'tax', 'tax_percent', 'gst_rate', 'tax_rate', 'gst_slab', 'tax_slab']
  },
  {
    key: 'tax_inclusive',
    label: 'Tax Inclusive',
    defaultValue: 'false',
    options: [
      { value: 'false', label: 'Exclusive (false)' },
      { value: 'true', label: 'Inclusive (true)' }
    ],
    aliases: ['gst_inclusive', 'inclusive', 'tax_incl', 'is_tax_inclusive', 'price_includes_tax']
  },
  {
    key: 'sku',
    label: 'SKU / Item Code',
    placeholder: 'Optional',
    aliases: ['code', 'item_code', 'product_code', 'short_code', 'barcode', 'item_id']
  },
  {
    key: 'kitchen_station',
    label: 'Kitchen Station',
    defaultValue: 'Main Kitchen',
    placeholder: 'e.g. Main Kitchen',
    aliases: ['station', 'kitchen', 'kot_station', 'counter', 'printer_station', 'department']
  },
  {
    key: 'description',
    label: 'Description',
    placeholder: 'Optional',
    aliases: ['desc', 'details', 'info', 'item_description', 'about', 'notes']
  },
  {
    key: 'available',
    label: 'Available',
    defaultValue: 'true',
    options: [
      { value: 'true', label: 'Available (true)' },
      { value: 'false', label: 'Hidden / Unavailable (false)' }
    ],
    aliases: ['is_available', 'active', 'in_stock', 'status', 'is_active', 'stock']
  }
];

export const CUSTOMER_CSV_COLUMNS: CsvTargetColumn[] = [
  {
    key: 'name',
    label: 'Customer Name',
    required: true,
    placeholder: 'Required if unmapped',
    aliases: ['customer_name', 'full_name', 'guest_name', 'client_name', 'cust_name', 'guest']
  },
  {
    key: 'phone',
    label: 'Phone / Mobile',
    required: true,
    placeholder: '10-digit mobile',
    aliases: ['mobile', 'mobile_no', 'phone_no', 'phone_number', 'mobile_number', 'contact', 'contact_no', 'whatsapp', 'number', 'tel']
  },
  {
    key: 'email',
    label: 'Email',
    placeholder: 'Optional',
    aliases: ['email_id', 'mail', 'e_mail', 'email_address']
  },
  {
    key: 'gstin',
    label: 'GSTIN',
    placeholder: 'Optional',
    aliases: ['gst', 'gst_no', 'gst_number', 'tax_id', 'gstin_no']
  },
  {
    key: 'address',
    label: 'Address',
    placeholder: 'Optional',
    aliases: ['location', 'street', 'full_address', 'addr', 'city', 'billing_address']
  },
  {
    key: 'tags',
    label: 'Tags',
    placeholder: 'e.g. VIP, Regular',
    aliases: ['tag', 'group', 'label', 'labels', 'segment', 'customer_group']
  },
  {
    key: 'notes',
    label: 'Notes',
    placeholder: 'Optional',
    aliases: ['note', 'remark', 'remarks', 'comment', 'comments', 'preferences']
  },
  {
    key: 'is_active',
    label: 'Active Status',
    defaultValue: 'true',
    options: [
      { value: 'true', label: 'Active (true)' },
      { value: 'false', label: 'Inactive (false)' }
    ],
    aliases: ['active', 'status', 'enabled']
  }
];

export const TABLE_CSV_COLUMNS: CsvTargetColumn[] = [
  {
    key: 'table_number',
    label: 'Table Number',
    required: true,
    placeholder: 'e.g. T1',
    aliases: ['table', 'table_no', 'number', 'no', 'name', 'code', 'table_name', 'label']
  },
  {
    key: 'floor_section',
    label: 'Floor / Section',
    defaultValue: 'Main Hall',
    placeholder: 'e.g. Main Hall',
    aliases: ['section', 'floor', 'area', 'hall', 'zone', 'dining_area', 'room']
  },
  {
    key: 'capacity',
    label: 'Capacity (Seats)',
    defaultValue: '4',
    placeholder: 'e.g. 4',
    aliases: ['seats', 'seating', 'pax', 'guests', 'chairs', 'table_capacity', 'size']
  },
  {
    key: 'status',
    label: 'Table Status',
    defaultValue: 'available',
    options: [
      { value: 'available', label: 'Available' },
      { value: 'reserved', label: 'Reserved' },
      { value: 'cleaning', label: 'Cleaning' },
      { value: 'occupied', label: 'Occupied' }
    ],
    aliases: ['table_status', 'state']
  },
  {
    key: 'is_active',
    label: 'Active Status',
    defaultValue: 'true',
    options: [
      { value: 'true', label: 'Active (true)' },
      { value: 'false', label: 'Inactive (false)' }
    ],
    aliases: ['active', 'enabled']
  }
];

export function buildStaffCsvColumns(roles: Array<{ slug: string; name: string }>): CsvTargetColumn[] {
  const roleOptions: CsvColumnOption[] =
    roles.length > 0
      ? roles
          .filter((r) => r.slug !== 'owner')
          .map((r) => ({ value: r.slug, label: `${r.name} (${r.slug})` }))
      : [
          { value: 'manager', label: 'Manager (manager)' },
          { value: 'cashier', label: 'Cashier (cashier)' },
          { value: 'captain', label: 'Captain (captain)' },
          { value: 'kitchen', label: 'Kitchen (kitchen)' }
        ];

  return [
    {
      key: 'username',
      label: 'Username',
      required: true,
      group: 'core',
      placeholder: 'e.g. cashier_rahul',
      aliases: ['user', 'user_name', 'login', 'login_id', 'staff_id']
    },
    {
      key: 'full_name',
      label: 'Full Name',
      required: true,
      group: 'core',
      placeholder: 'e.g. Rahul Sharma',
      aliases: ['name', 'staff_name', 'employee_name', 'emp_name']
    },
    {
      key: 'mobile',
      label: 'Mobile',
      group: 'core',
      placeholder: '10-digit mobile',
      aliases: ['phone', 'phone_no', 'mobile_no', 'contact', 'contact_no']
    },
    {
      key: 'email',
      label: 'Email',
      group: 'core',
      placeholder: 'Optional',
      aliases: ['email_id', 'mail', 'e_mail']
    },
    {
      key: 'role',
      label: 'Role',
      required: true,
      group: 'core',
      defaultValue: roleOptions[0]?.value || 'cashier',
      options: roleOptions,
      aliases: ['user_role', 'staff_role', 'permission_role']
    },
    {
      key: 'password',
      label: 'Default Password',
      required: true,
      group: 'core',
      placeholder: 'For new staff accounts',
      aliases: ['pass', 'pwd', 'pin', 'login_password']
    },
    {
      key: 'is_active',
      label: 'Active Status',
      group: 'core',
      defaultValue: 'true',
      options: [
        { value: 'true', label: 'Active (true)' },
        { value: 'false', label: 'Inactive (false)' }
      ],
      aliases: ['active', 'status', 'enabled']
    },
    {
      key: 'branch_code',
      label: 'Branch Code',
      group: 'core',
      placeholder: 'Optional',
      aliases: ['branch', 'outlet', 'outlet_code', 'store_code']
    },
    { key: 'employee_code', label: 'Employee Code', group: 'extra', aliases: ['emp_code', 'emp_id', 'code'] },
    {
      key: 'gender',
      label: 'Gender',
      group: 'extra',
      options: [
        { value: 'male', label: 'Male' },
        { value: 'female', label: 'Female' },
        { value: 'other', label: 'Other' }
      ],
      aliases: ['sex']
    },
    { key: 'date_of_birth', label: 'Date of Birth', group: 'extra', placeholder: 'YYYY-MM-DD', aliases: ['dob', 'birth_date', 'birthday'] },
    { key: 'blood_group', label: 'Blood Group', group: 'extra', placeholder: 'e.g. B+', aliases: ['blood'] },
    { key: 'father_or_spouse_name', label: 'Father / Spouse Name', group: 'extra', aliases: ['father_name', 'spouse_name', 'guardian_name'] },
    {
      key: 'marital_status',
      label: 'Marital Status',
      group: 'extra',
      options: [
        { value: 'single', label: 'Single' },
        { value: 'married', label: 'Married' },
        { value: 'other', label: 'Other' }
      ],
      aliases: ['marital']
    },
    { key: 'aadhaar_number', label: 'Aadhaar Number', group: 'extra', aliases: ['aadhaar', 'aadhar', 'aadhar_no'] },
    { key: 'pan_number', label: 'PAN Number', group: 'extra', aliases: ['pan', 'pan_no'] },
    { key: 'address', label: 'Address', group: 'extra', aliases: ['street', 'full_address', 'addr'] },
    { key: 'city', label: 'City', group: 'extra', aliases: ['town'] },
    { key: 'state', label: 'State', group: 'extra', aliases: ['province'] },
    { key: 'pin_code', label: 'PIN Code', group: 'extra', aliases: ['pincode', 'zip', 'postal_code'] },
    { key: 'designation', label: 'Designation', group: 'extra', aliases: ['job_title', 'position', 'title'] },
    { key: 'department', label: 'Department', group: 'extra', aliases: ['dept', 'team'] },
    { key: 'joining_date', label: 'Joining Date', group: 'extra', placeholder: 'YYYY-MM-DD', aliases: ['doj', 'join_date', 'start_date'] },
    {
      key: 'employment_type',
      label: 'Employment Type',
      group: 'extra',
      defaultValue: 'full_time',
      options: [
        { value: 'full_time', label: 'Full Time (full_time)' },
        { value: 'part_time', label: 'Part Time (part_time)' },
        { value: 'contract', label: 'Contract (contract)' },
        { value: 'intern', label: 'Intern (intern)' }
      ],
      aliases: ['emp_type', 'work_type', 'job_type']
    },
    { key: 'shift_timing', label: 'Shift Timing', group: 'extra', placeholder: 'e.g. 10 AM - 7 PM', aliases: ['shift', 'timing', 'hours'] },
    { key: 'monthly_salary', label: 'Monthly Salary', group: 'extra', placeholder: 'e.g. 18000', aliases: ['salary', 'pay', 'ctc', 'wage'] },
    { key: 'bank_account_holder', label: 'Bank Account Holder', group: 'extra', aliases: ['account_holder', 'beneficiary'] },
    { key: 'bank_name', label: 'Bank Name', group: 'extra', aliases: ['bank'] },
    { key: 'bank_account_number', label: 'Bank Account Number', group: 'extra', aliases: ['account_no', 'account_number', 'ac_no'] },
    { key: 'bank_ifsc', label: 'Bank IFSC', group: 'extra', aliases: ['ifsc', 'ifsc_code'] },
    { key: 'emergency_contact_name', label: 'Emergency Contact Name', group: 'extra', aliases: ['emergency_name', 'ice_name'] },
    { key: 'emergency_contact_relation', label: 'Emergency Relation', group: 'extra', aliases: ['emergency_relation', 'relation'] },
    { key: 'emergency_contact_phone', label: 'Emergency Phone', group: 'extra', aliases: ['emergency_phone', 'emergency_mobile'] },
    { key: 'qualifications', label: 'Qualifications', group: 'extra', aliases: ['education', 'qualification', 'degree'] },
    { key: 'experience_summary', label: 'Experience Summary', group: 'extra', aliases: ['experience', 'exp'] },
    { key: 'notes', label: 'Notes', group: 'extra', aliases: ['note', 'remarks', 'remark'] }
  ];
}
