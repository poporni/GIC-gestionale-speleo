/* Normalizza un link inserito a mano: vuoto → null; senza http(s):// aggiunge https:// */
export const normalizzaLink = (s: string): string | null => {
  const t = s.trim();
  if (!t) return null;
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
};
