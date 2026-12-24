// The switches of the demo page. Each one is a link to the page with another parameter, which
// setup.js applies. A document list on this machine can be given as /@fs/<its absolute path>.
const params = new URLSearchParams(location.search);

const french = {
  search: 'Rechercher',
  results: 'Résultats de recherche',
  noResults: 'Aucun résultat.',
  close: 'Fermer',
  tipTypos: 'Vérifiez l’orthographe de votre recherche',
  tipKeywords: 'Essayez d’autres mots, ou des mots plus généraux',
  kbdNavigate: 'pour naviguer',
  kbdSelect: 'pour choisir',
  kbdClose: 'pour fermer',
  fullSearch: 'Recherche complète',
  switchFullSearch: 'Passer à la recherche complète',
  simpleSearch: 'Recherche simple',
  switchSimpleSearch: 'Passer à la recherche simple',
  recent: 'Récentes',
  clear: 'Effacer',
  typeToSearch: 'Tapez pour lancer une recherche',
  minLength: 'Tapez au moins {min} caractères',
  filters: 'Sections',
  filterAll: 'Tout',
  tryAllSections: 'Chercher dans toutes les sections',
  fuzzyMatch: 'Correspondance approximative',
  preview: 'Aperçu',
  openPage: 'Ouvrir la page',
  matchingSections: 'Sections correspondantes',
  noPreview: 'Aucun aperçu',
  loading: 'Chargement des résultats',
  resultsCount_one: '{count} résultat pour « {term} »',
  resultsCount_other: '{count} résultats pour « {term} »',
  matchesInPage_one: '{count} occurrence dans cette page',
  matchesInPage_other: '{count} occurrences dans cette page',
  moreSections_one: 'Afficher {count} section de plus',
  moreSections_other: 'Afficher {count} sections de plus',
};

const switches = [
  ['Light', { theme: null }],
  ['Dark', { theme: 'dark' }],
  ['Left to right', { dir: null }],
  ['Right to left', { dir: 'rtl' }],
  ['English', { strings: null, lang: null }],
  ['French', { strings: JSON.stringify(french), lang: 'fr' }],
  ['Result links as they are', { 'query-param': null }],
  ['Result links with ?q=', { 'query-param': 'q' }],
];

// The address of this page with some parameters changed. `null` removes one.
function address(changes) {
  const next = new URLSearchParams(params);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) next.delete(name);
    else next.set(name, value);
  }
  const query = next.toString();
  return query ? `?${query}` : location.pathname;
}

const list = document.getElementById('switches');
for (const [label, changes] of switches) {
  const link = document.createElement('a');
  link.textContent = label;
  link.href = address(changes);
  const current = Object.entries(changes).every(([name, value]) => params.get(name) === value);
  if (current) link.setAttribute('aria-current', 'true');
  const item = document.createElement('li');
  item.append(link);
  list.append(item);
}

const source = document.getElementById('src');
source.value = params.get('src') ?? '/fixtures/site.json';
document.getElementById('source').addEventListener('submit', (event) => {
  event.preventDefault();
  location.href = address({ src: source.value || null });
});
document.getElementById('blocks').href = `blocks.html${location.search}`;
