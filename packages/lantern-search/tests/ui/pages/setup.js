// Sets up a test page from the parameters of its address, then binds the search button.
//
//   dir=rtl          the page reads right to left
//   theme=dark       the page is dark
//   eager            the components are loaded at once, not on first use
//   src, stemmer, filters, query-param, storage-key, strings, lang
//                    set as attributes on the element with the settings
import { bindSearch } from '../../../dist/lantern-ui-loader.js';

const params = new URLSearchParams(location.search);
const root = document.documentElement;
if (params.has('dir')) root.dir = params.get('dir');
if (params.get('theme') === 'dark') root.dataset.theme = 'dark';

for (const settings of document.querySelectorAll('lantern-modal, lantern-config')) {
  for (const name of [
    'src',
    'stemmer',
    'filters',
    'query-param',
    'storage-key',
    'strings',
    'lang',
  ]) {
    if (params.has(name)) settings.setAttribute(name, params.get(name));
  }
}

const load = () => import('../../../dist/lantern-ui.js');
window.searchBinding = bindSearch({ load });
if (params.has('eager') || document.querySelector('lantern-config')) await load();
window.componentsReady = true;
