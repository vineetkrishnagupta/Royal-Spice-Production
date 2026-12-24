import { CmsCorePageTemplate, generateCorePageMetadata } from '@/components/CmsCorePageTemplate';

export const revalidate = 60;

export async function generateMetadata() {
  return generateCorePageMetadata('about', '/about');
}

export default async function AboutPage() {
  return <CmsCorePageTemplate slug="about" pathname="/about" mode="about" />;
}
