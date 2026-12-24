import { CmsCorePageTemplate, generateCorePageMetadata } from '@/components/CmsCorePageTemplate';

export const revalidate = 60;

export async function generateMetadata() {
  return generateCorePageMetadata('support', '/support');
}

export default async function SupportPage() {
  return <CmsCorePageTemplate slug="support" pathname="/support" mode="support" />;
}
