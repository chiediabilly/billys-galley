// One form for one and many, applied alike to plates, allergies, list words and the food table.
const singular = (word: string) =>
  word.replace(/ies?$/, "y").replace(/([^s])s$/, "$1").replace(/(ch|sh|x|o)e$/, "$1");
export const words = (s: string) => (s.toLowerCase().match(/[a-z]+/g) ?? []).map(singular);
