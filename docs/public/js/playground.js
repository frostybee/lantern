// The playground of the documentation: a search on the pages of this site with its options as
// controls, and the score and the matched words of each result. demo.js loads this file on a page
// that has an element with data-demo="playground".
const base = ((window.__SARDE__ && window.__SARDE__.basePath) || '/').replace(/\/$/, '');
const vendor = `${base}/assets/vendor/lantern/`;

// The four boosts, each with its default and the range of its slider.
const BOOSTS = [
  ['exact', 'Whole word', 2, 5],
  ['title', 'Title', 1, 3],
  ['parent', 'Parent page', 1.5, 3],
  ['synonym', 'Synonym', 0.8, 1.5],
];
// The options that are on or off, each with its default.
const SWITCHES = [
  ['typos', true],
  ['whole', false],
  ['exactAccents', true],
];
const SYNONYMS = '[["i18n", "internationalization"]]';

function element(name, properties = {}, children = []) {
  const node = Object.assign(document.createElement(name), properties);
  node.append(...children);
  return node;
}
const labelled = (text, ...controls) =>
  element('label', {}, [element('span', { textContent: text }), ...controls]);

async function start(place) {
  const [{ createSearch }, english, documents] = await Promise.all([
    import(`${vendor}lantern-search.js`),
    import(`${vendor}stemmers/en.js`),
    fetch(`${base}/search-index.en.json`).then((response) => response.json()),
  ]);

  const query = element('input', { type: 'search', value: 'search index', ariaLabel: 'Search' });
  const match = element(
    'select',
    {},
    ['auto', 'all', 'any'].map((value) => element('option', { textContent: value })),
  );
  const switches = Object.fromEntries(
    SWITCHES.map(([name, checked]) => [name, element('input', { type: 'checkbox', checked })]),
  );
  const sliders = Object.fromEntries(
    BOOSTS.map(([name, , value, max]) => [
      name,
      element('input', { type: 'range', min: 0, max, step: 0.1, value }),
    ]),
  );
  const amounts = Object.fromEntries(BOOSTS.map(([name]) => [name, element('output')]));
  const reset = element('button', { type: 'button', textContent: 'Reset' });
  const synonyms = element('textarea', {
    rows: 3,
    value: SYNONYMS,
    ariaLabel: 'Synonyms, as JSON',
    spellcheck: false,
  });
  const problem = element('p', { className: 'playground-error', role: 'alert' });
  const status = element('p', { className: 'playground-status', role: 'status' });
  const results = element('ol');
  const code = element('pre');

  place.append(
    element('form', {}, [
      element('fieldset', {}, [
        element('legend', { textContent: 'Matching' }),
        labelled('match', match),
        ...Object.entries(switches).map(([name, box]) => labelled(name, box)),
      ]),
      element('fieldset', {}, [
        element('legend', { textContent: 'Boosts' }),
        ...BOOSTS.map(([name, text]) => labelled(text, sliders[name], amounts[name])),
        reset,
      ]),
      element('fieldset', {}, [element('legend', { textContent: 'Synonyms' }), synonyms, problem]),
      element('fieldset', {}, [element('legend', { textContent: 'The options attribute' }), code]),
    ]),
    element('div', {}, [query, status, results]),
  );
  place.querySelector('form').addEventListener('submit', (event) => event.preventDefault());

  // A search is made again only for other synonyms: the other options are those of a query.
  let search;
  let table = '';
  async function searchFor(text) {
    if (search && text === table) return search;
    const parsed = text.trim() ? JSON.parse(text) : [];
    search = await createSearch({ language: 'en', ...english, documents, synonyms: parsed });
    table = text;
    return search;
  }

  // The options that differ from the defaults, as a site would write them.
  function changed() {
    const options = {};
    if (match.value !== 'auto') options.match = match.value;
    for (const [name, usual] of SWITCHES) {
      if (switches[name].checked !== usual) options[name] = switches[name].checked;
    }
    const boosts = {};
    for (const [name, , value] of BOOSTS) {
      if (Number(sliders[name].value) !== value) boosts[name] = Number(sliders[name].value);
    }
    if (Object.keys(boosts).length) options.boosts = boosts;
    return options;
  }

  let run = 0;
  async function update() {
    const mine = ++run;
    for (const [name] of BOOSTS) amounts[name].textContent = Number(sliders[name].value).toFixed(1);
    const options = changed();
    let found;
    try {
      const ready = await searchFor(synonyms.value);
      const started = performance.now();
      found = await ready.query(query.value, { ...options, detail: true, limit: 10, sections: 3 });
      found.time = performance.now() - started;
      problem.textContent = '';
    } catch (error) {
      problem.textContent = error.message;
      return;
    }
    if (mine !== run) return;
    const table = synonyms.value.trim() ? JSON.parse(synonyms.value) : [];
    code.textContent = JSON.stringify({ ...options, ...(table.length && { synonyms: table }) });
    status.textContent =
      `${found.total} ${found.total === 1 ? 'page' : 'pages'} in ${found.time.toFixed(1)} ms` +
      (found.corrected ? `, for "${found.corrected}"` : '') +
      (found.total > found.pages.length ? `. The first ${found.pages.length}:` : '');
    results.replaceChildren(
      ...found.pages.map((page) =>
        element('li', {}, [
          element('span', { className: 'playground-score', textContent: page.score.toFixed(1) }),
          element('a', { href: page.url, textContent: page.page.title }),
          element('div', {
            className: 'playground-words',
            textContent: `${page.fuzzy ? 'by a correction, ' : ''}words: ${page.words.join(', ') || 'none'}`,
          }),
          element(
            'ul',
            { className: 'playground-sections' },
            page.sections.map(({ document: section, score }) =>
              element('li', { textContent: `${score.toFixed(1)}  ${section.title}` }),
            ),
          ),
        ]),
      ),
    );
  }

  reset.addEventListener('click', () => {
    for (const [name, , value] of BOOSTS) sliders[name].value = value;
    void update();
  });
  place.addEventListener('input', () => void update());
  await update();
}

for (const place of document.querySelectorAll('[data-demo="playground"]')) void start(place);
