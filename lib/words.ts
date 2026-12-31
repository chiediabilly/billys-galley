// One form for one and many, applied alike to plates, allergies, list words and the food table.
const singular = (word: string) =>
  word.replace(/ies?$/, "y").replace(/([^s])s$/, "$1").replace(/(ch|sh|x|o)e$/, "$1");
// Accents come off first, so «crème brûlée», «satè» and «supplì» are the words they are.
const LETTERS: Record<string, string> = { "œ": "oe", "æ": "ae", "ß": "ss", "ø": "o", "ł": "l" };
export const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[œæßøł]/g, (c) => LETTERS[c]!);
export const words = (s: string) => (fold(s).match(/[a-z]+/g) ?? []).map(singular);
