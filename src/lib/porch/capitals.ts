// Capital first letters for names people type: full names, cities, church, ministry and office
// names. Only the FIRST letter of each word is changed; the rest stays exactly as typed, so
// "McDonald" and "DeSouza" are kept; after an apostrophe or hyphen a new word starts: "O'Neil", "Mary-Jane". Small joining words inside a name ("of", "the",
// "and", "de", "van"…) are left as typed, so "church of the living god" → "Church of the Living God".
// Usernames and emails never pass through here.
const JOINERS = new Set(["of", "the", "and", "in", "on", "at", "for", "to", "a", "an", "de", "da", "du", "van", "von", "der", "den", "la", "le", "bin", "al", "el"]);

export function capitalWords(value: string): string {
  if (!value) return value;
  let wordIndex = 0;
  return value.replace(/[^\s-]+/gu, (word) => {
    const first = wordIndex === 0;
    wordIndex += 1;
    if (!first && JOINERS.has(word)) return word;
    // An email or a web address typed into a name field is left alone.
    if (word.includes("@") || /^www\.|:\/\//i.test(word)) return word;
    const letter = word.match(/\p{L}/u);
    if (!letter || letter.index === undefined) return word;
    // Only a word that starts with its letter (or after an opening bracket or quote) is changed.
    if (!/^[("'“‘]*$/u.test(word.slice(0, letter.index))) return word;
    const capped = word.slice(0, letter.index) + letter[0].toLocaleUpperCase() + word.slice(letter.index + 1);
    // The letter after the apostrophe in O'Neil, D'Souza, L'Amour (a one-letter start), but
    // never in John's, don't or St. Mary's.
    return capped.replace(/^([("'“‘]*\p{L}['’])(\p{Ll})/u, (_, start: string, next: string) => start + next.toLocaleUpperCase());
  });
}
