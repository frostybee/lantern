// Sets up a test page from the parameters of its address, then binds the search button.
//
//   dir=rtl          the page reads right to left
//   theme=dark       the page is dark
//   eager            the components are loaded at once, not on first use
//   shortcut         the shortcut of the search, as JSON
//   no-credit        the modal without the link to Lanterno
//   src, filters, options, query-param, storage-key, strings, lang
//                    set as attributes on the element with the settings
//
// Another website can open this page with any parameters. So the address of the stemmer, which is
// code, cannot be given, and the search index must be one that the test server gives.
import { bindSearch } from '../../../dist/lanterno-ui-loader.js';

const params = new URLSearchParams(location.search);
const root = document.documentElement;
if (params.has('dir')) root.dir = params.get('dir');
if (params.get('theme') === 'dark') root.dataset.theme = 'dark';

const names = ['src', 'filters', 'options', 'query-param', 'storage-key', 'strings', 'lang'];
for (const settings of document.querySelectorAll('lanterno-modal, lanterno-config')) {
  for (const name of names) {
    const value = params.get(name);
    if (value === null) continue;
    if (name === 'src' && !/^\/fixtures\/\w+\.json$/.test(value)) continue;
    settings.setAttribute(name, value);
  }
}

if (params.has('no-credit')) {
  document.querySelector('lanterno-modal')?.setAttribute('no-credit', '');
}

const load = () => import('../../../dist/lanterno-ui.js');
const shortcut = JSON.parse(params.get('shortcut') ?? 'true');
window.searchBinding = bindSearch({ load, shortcut });
if (params.has('eager') || document.querySelector('lanterno-config')) await load();
window.componentsReady = true;
