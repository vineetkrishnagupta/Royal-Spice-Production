import { CmsCorePageTemplate, generateCorePageMetadata } from '@/components/CmsCorePageTemplate';

export const revalidate = 60;

export async function generateMetadata() {
  return generateCorePageMetadata('book-meeting', '/book-meeting');
}

export default async function BookMeetingPage() {
  return <CmsCorePageTemplate slug="book-meeting" pathname="/book-meeting" mode="meeting" />;
}
