import { revalidatePath, revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  const expectedSecret =
    process.env.WEBSITE_REVALIDATE_SECRET || 'vyaparbite-local-revalidate-secret';
  const providedSecret = req.headers.get('x-revalidate-secret') || '';

  if (expectedSecret && providedSecret !== expectedSecret) {
    return NextResponse.json({ success: false, message: 'Unauthorized revalidation request' }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const tags: string[] = Array.isArray(body?.tags) ? body.tags : ['website-cms'];
    for (const tag of tags) {
      if (typeof tag === 'string' && tag.trim()) {
        revalidateTag(tag.trim());
      }
    }
    revalidatePath('/', 'layout');
    return NextResponse.json({ success: true, revalidated: tags });
  } catch {
    return NextResponse.json({ success: false, message: 'Revalidation error' }, { status: 500 });
  }
}
