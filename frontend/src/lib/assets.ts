const baseUrl = import.meta.env.BASE_URL;

export function assetUrl(path?: string | null) {
  if (!path) return `${baseUrl}hero.webp`;
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  return `${baseUrl}${path.replace(/^\/+/, "")}`;
}
