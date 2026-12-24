import { CmsCorePageTemplate, generateCorePageMetadata } from '@/components/CmsCorePageTemplate';

export const revalidate = 60;

export async function generateMetadata() {
  return generateCorePageMetadata('request-demo', '/request-demo');
}

export default async function RequestDemoPage() {
  return <CmsCorePageTemplate slug="request-demo" pathname="/request-demo" mode="demo" />;
}
