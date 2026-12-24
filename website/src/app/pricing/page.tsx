import { CmsCorePageTemplate, generateCorePageMetadata } from '@/components/CmsCorePageTemplate';

export const revalidate = 60;

export async function generateMetadata() {
  return generateCorePageMetadata('pricing', '/pricing');
}

export default async function PricingPage() {
  return <CmsCorePageTemplate slug="pricing" pathname="/pricing" mode="pricing" />;
}
