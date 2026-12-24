import Image, { ImageProps } from 'next/image';
import { isLocalLoopbackMediaUrl, resolveCmsMediaUrl } from '@/lib/websiteApi';

interface CmsImageProps extends Omit<ImageProps, 'src'> {
  src: string | null | undefined;
}

export function CmsImage({ src, alt, unoptimized, ...rest }: CmsImageProps) {
  const resolved = resolveCmsMediaUrl(src);
  if (!resolved) return null;
  const shouldBypassOptimizer = unoptimized ?? isLocalLoopbackMediaUrl(resolved);

  return <Image src={resolved} alt={alt} unoptimized={shouldBypassOptimizer} {...rest} />;
}
