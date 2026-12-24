import { CmsCorePageTemplate, generateCorePageMetadata } from '@/components/CmsCorePageTemplate';

export const revalidate = 60;

export async function generateMetadata() {
  return generateCorePageMetadata('solutions', '/solutions');
}

export default async function SolutionsPage() {
  return <CmsCorePageTemplate slug="solutions" pathname="/solutions" mode="solutions" />;
}
