import { NextResponse } from 'next/server';
import { getAuthenticatedAdmin } from '@/lib/admin-auth';
import { createAdminSupabase } from '@/lib/supabase/admin';

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function sniff(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
  return null;
}

export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const formData = await request.formData();
  const file = formData.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'No file provided' }, { status: 400 });
  if (file.size === 0 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'حجم الصورة يجب ألا يتجاوز 5 ميغابايت' }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const realType = sniff(bytes); // trust the file's magic bytes, not the client's claim
  if (!realType || !ALLOWED[realType]) {
    return NextResponse.json({ error: 'يُسمح فقط بصور JPG أو PNG أو WEBP أو GIF' }, { status: 400 });
  }

  const path = `products/${crypto.randomUUID()}.${ALLOWED[realType]}`;
  const supabase = createAdminSupabase();
  const { error } = await supabase.storage.from('product-images').upload(path, bytes, {
    contentType: realType,
    upsert: false,
  });
  if (error) return NextResponse.json({ error: 'فشل رفع الصورة' }, { status: 400 });

  const { data } = supabase.storage.from('product-images').getPublicUrl(path);
  return NextResponse.json({ url: data.publicUrl });
}
