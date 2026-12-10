// Monta a URL da foto de um médico a partir do valor salvo em Doctor.slugFoto.
//
// - URL completa (http/https): usada como está.
// - Nome de arquivo: buscado na URL base de fotos (Vercel Blob, definida em
//   NEXT_PUBLIC_DOCTOR_PHOTOS_BASE_URL) ou, se não definida, em /doctors/ (pasta local).
// - Sem foto ou "default.jpg": retorna null (a UI mostra um placeholder).

const PHOTOS_BASE =
  (process.env.NEXT_PUBLIC_DOCTOR_PHOTOS_BASE_URL || "/doctors").replace(/\/$/, "");

const NO_PHOTO = new Set(["", "default.jpg", "default.png", "placeholder.jpg"]);

export function doctorPhotoUrl(slug: string | null | undefined): string | null {
  if (!slug || NO_PHOTO.has(slug)) return null;
  if (slug.startsWith("http://") || slug.startsWith("https://")) return slug;
  return `${PHOTOS_BASE}/${encodeURIComponent(slug)}`;
}
