export interface PublicConfig {
  app: {
    name: string;
    defaultCurrency: string;
    defaultTimeZone: string;
    defaultLocale: string;
    supportEmail?: string;
  };
  auth: {
    minPasswordLength: number;
  };
  branding: {
    name?: string;
    supportEmail?: string;
    supportPhone?: string;
  };
}

export interface SessionData {
  userId: string;
  username: string;
  fullName: string;
  scope: 'super_admin' | 'tenant_user';
  tenantId: string | null;
  mustChangePassword: boolean;
  roles: Array<{ id: string; slug: string; name: string }>;
  permissions: string[];
}
