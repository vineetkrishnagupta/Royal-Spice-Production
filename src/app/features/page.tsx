import { CmsCorePageTemplate, generateCorePageMetadata } from '@/components/CmsCorePageTemplate';

export const revalidate = 60;

export async function generateMetadata() {
  return generateCorePageMetadata('features', '/features');
}

export default async function FeaturesPage() {
  return <CmsCorePageTemplate slug="features" pathname="/features" />;
}
