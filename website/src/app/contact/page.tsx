import { CmsCorePageTemplate, generateCorePageMetadata } from '@/components/CmsCorePageTemplate';

export const revalidate = 60;

export async function generateMetadata() {
  return generateCorePageMetadata('contact', '/contact');
}

export default async function ContactPage() {
  return <CmsCorePageTemplate slug="contact" pathname="/contact" mode="contact" />;
}
