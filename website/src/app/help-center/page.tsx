import { CmsCorePageTemplate, generateCorePageMetadata } from '@/components/CmsCorePageTemplate';

export const revalidate = 60;

export async function generateMetadata() {
  return generateCorePageMetadata('help-center', '/help-center');
}

export default async function HelpCenterPage() {
  return <CmsCorePageTemplate slug="help-center" pathname="/help-center" />;
}
