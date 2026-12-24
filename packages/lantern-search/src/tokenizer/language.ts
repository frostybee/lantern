// stemmerModule names the stemmer module of a site language: its base
// subtag ("pt-BR" -> "pt"), with Bokmal and Nynorsk sharing the Norwegian
// module, `available` is the consumer's list of modules that exist; a language
// outside it has none and gives "". Without the list the name
// is given, for the import to be attempted.
export function stemmerModule(lang: string, available?: readonly string[]): string {
  let base = lang.toLowerCase().split(/[-_]/)[0];
  if (base === 'nb' || base === 'nn') base = 'no';
  if (Array.isArray(available) && available.indexOf(base) === -1) return '';
  return base;
}
