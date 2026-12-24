import { CmsCorePageTemplate, generateCorePageMetadata } from '@/components/CmsCorePageTemplate';

export const revalidate = 60;

export async function generateMetadata() {
  return generateCorePageMetadata('documentation', '/documentation');
}

export default async function DocumentationPage() {
  return <CmsCorePageTemplate slug="documentation" pathname="/documentation" />;
}
