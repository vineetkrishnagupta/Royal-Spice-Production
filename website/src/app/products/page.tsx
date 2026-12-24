import { CmsCorePageTemplate, generateCorePageMetadata } from '@/components/CmsCorePageTemplate';

export const revalidate = 60;

export async function generateMetadata() {
  return generateCorePageMetadata('products', '/products');
}

export default async function ProductsPage() {
  return <CmsCorePageTemplate slug="products" pathname="/products" />;
}
