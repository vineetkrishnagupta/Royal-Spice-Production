import { CmsCorePageTemplate, generateCorePageMetadata } from '@/components/CmsCorePageTemplate';

export const revalidate = 60;

export async function generateMetadata() {
  return generateCorePageMetadata('faq', '/faq');
}

export default async function FaqPage() {
  return <CmsCorePageTemplate slug="faq" pathname="/faq" mode="faq" />;
}
