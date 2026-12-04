/**
 * 将根相对静态资源路径（如 /assets/...、/data/...）解析为兼容子路径部署（如 GitHub Pages）的 URL。
 */
export function resolvePublicUrl(url) {
  if (typeof url !== 'string') return url;
  const trimmed = url.trim();
  if (!trimmed) return trimmed;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\.)/i.test(trimmed)) {
    return trimmed;
  }
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  if (trimmed.startsWith('/')) {
    if (normalizedBase !== '/' && trimmed.startsWith(normalizedBase)) {
      return trimmed;
    }
    return `${normalizedBase}${trimmed.slice(1)}`;
  }
  return `${normalizedBase}${trimmed}`;
}
