// The live demos of the pages, on the index of this site. A button with data-demo="modal" opens a
// search modal of its own, and an element with data-demo="blocks" is filled with the separate
// components. They are the ones the site's own search uses. An element with
// data-demo="playground" gets the playground of playground.js.
(function () {
  const buttons = document.querySelectorAll('[data-demo="modal"]');
  const blocks = document.querySelectorAll('[data-demo="blocks"]');
  const base = ((window.__SARDE__ && window.__SARDE__.basePath) || '/').replace(/\/$/, '');
  const vendor = `${base}/assets/vendor/lanterno/`;
  const strings = {
    fr: {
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
      searchBy: 'Recherche par {name}',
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
    },
  };
  const source = {
    src: `${base}/search-index.en.json`,
    lang: 'en',
    stemmer: `${vendor}stemmers/en.js`,
    'storage-key': 'lanterno-docs-demo',
  };
  function element(name, settings = {}) {
    const node = document.createElement(name);
    for (const [key, value] of Object.entries(settings)) if (value) node.setAttribute(key, value);
    return node;
  }

  buttons.forEach((button, index) => {
    let modal;
    button.addEventListener('click', async () => {
      if (!modal) {
        await import(`${vendor}lanterno-ui.js`);
        modal = element('lanterno-modal', {
          ...source,
          instance: `demo-${index}`,
          options: button.dataset.options,
          class: `sarde-search-modal ${button.dataset.class || ''}`,
        });
        if (button.dataset.strings) modal.strings = strings[button.dataset.strings];
        document.body.append(modal);
      }
      modal.open();
    });
    button.disabled = false;
  });

  // The playground has a file of its own, loaded on its page only.
  if (document.querySelector('[data-demo="playground"]')) void import(`${base}/js/playground.js`);

  if (blocks.length) void import(`${vendor}lanterno-ui.js`);
  blocks.forEach((place, index) => {
    const instance = `demo-blocks-${index}`;
    const columns = element('div', { class: 'demo-columns' });
    columns.append(
      element('lanterno-results', { instance }),
      element('lanterno-preview', { instance }),
    );
    place.append(
      element('lanterno-config', { ...source, instance, mode: 'full' }),
      element('lanterno-input', { instance }),
      element('lanterno-filters', { instance }),
      columns,
    );
  });
})();
