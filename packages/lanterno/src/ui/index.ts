// The components of lanterno: a search modal, and the blocks it is made of. Loading this
// module defines the elements. It needs a browser, and the search library next to it.
//
//   <lanterno-modal src="/search-index.en.json" lang="en"></lanterno-modal>
//
// A page that should not load the components until search is used loads `lanterno/ui/loader`
// instead, which binds a button and the keyboard shortcut and loads this module on first use.
import {
  LanternoConfig,
  LanternoFilters,
  LanternoInput,
  LanternoPreview,
  LanternoResults,
} from './blocks';
import { LanternoModal } from './modal';

export {
  LanternoConfig,
  LanternoFilters,
  LanternoInput,
  LanternoModal,
  LanternoPreview,
  LanternoResults,
};
export { InstanceElement, SettingsElement } from './elements';
export { type Settings, SearchController, controllerFor } from './controller';
export { DEFAULT_STRINGS, type PluralKey, type StringKey, type StringSettings } from './strings';
export type { ComponentOptions } from './options';
export type { DocumentList } from './documents';

/** The elements by name. <lanterno-config> comes first: the settings of an instance are then known
 * before its blocks ask for documents. */
const ELEMENTS: [string, CustomElementConstructor][] = [
  ['lanterno-config', LanternoConfig],
  ['lanterno-modal', LanternoModal],
  ['lanterno-input', LanternoInput],
  ['lanterno-filters', LanternoFilters],
  ['lanterno-results', LanternoResults],
  ['lanterno-preview', LanternoPreview],
];

/** Defines the elements that are not defined yet. Loading the module calls it. */
export function defineElements(): void {
  for (const [name, element] of ELEMENTS) {
    if (!customElements.get(name)) customElements.define(name, element);
  }
}

defineElements();

declare global {
  interface HTMLElementTagNameMap {
    'lanterno-config': LanternoConfig;
    'lanterno-modal': LanternoModal;
    'lanterno-input': LanternoInput;
    'lanterno-filters': LanternoFilters;
    'lanterno-results': LanternoResults;
    'lanterno-preview': LanternoPreview;
  }
}
