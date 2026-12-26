/**
 * Transforms remote image URLs to serve WebP / auto-format and auto-quality
 * (Cloudinary f_auto,q_auto; Unsplash fm=webp&auto=format&q=80) while leaving
 * local .webp assets and base64 data URIs untouched.
 */
export function optimizeImageUrl(url, { width = 1000, quality = 'auto', format = 'auto' } = {}) {
  const raw = String(url || '').trim();
  if (!raw || raw.startsWith('data:') || raw.startsWith('/')) return raw;

  if (raw.includes('res.cloudinary.com') && raw.includes('/upload/') && !raw.includes('f_auto')) {
    const transforms = [`f_${format}`, `q_${quality}`, ...(width ? [`w_${width}`, 'c_limit'] : [])].join(',');
    return raw.replace('/upload/', `/upload/${transforms}/`);
  }

  if (raw.includes('images.unsplash.com')) {
    try {
      const parsed = new URL(raw);
      if (!parsed.searchParams.has('fm')) parsed.searchParams.set('fm', 'webp');
      if (!parsed.searchParams.has('auto')) parsed.searchParams.set('auto', 'format');
      if (!parsed.searchParams.has('q')) parsed.searchParams.set('q', quality === 'auto' ? '80' : String(quality));
      if (width && !parsed.searchParams.has('w')) parsed.searchParams.set('w', String(width));
      return parsed.toString();
    } catch {
      return raw;
    }
  }

  return raw;
}
