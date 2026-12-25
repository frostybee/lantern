// The components of lantern-search: a search modal, and the blocks it is made of. Loading this
// module defines the elements. It needs a browser, and the search library next to it.
//
//   <lantern-modal src="/search-index.en.json" lang="en"></lantern-modal>
//
// A page that should not load the components until search is used loads `lantern-search/ui/loader`
// instead, which binds a button and the keyboard shortcut and loads this module on first use.
import {
  LanternConfig,
  LanternFilters,
  LanternInput,
  LanternPreview,
  LanternResults,
} from './blocks';
import { LanternModal } from './modal';

export {
  LanternConfig,
  LanternFilters,
  LanternInput,
  LanternModal,
  LanternPreview,
  LanternResults,
};
export { InstanceElement, SettingsElement } from './elements';
export { type Settings, SearchController, controllerFor } from './controller';
export { DEFAULT_STRINGS, type PluralKey, type StringKey, type StringSettings } from './strings';
export type { ComponentOptions } from './options';
export type { DocumentList } from './documents';

/** The elements by name. <lantern-config> comes first: the settings of an instance are then known
 * before its blocks ask for documents. */
const ELEMENTS: [string, CustomElementConstructor][] = [
  ['lantern-config', LanternConfig],
  ['lantern-modal', LanternModal],
  ['lantern-input', LanternInput],
  ['lantern-filters', LanternFilters],
  ['lantern-results', LanternResults],
  ['lantern-preview', LanternPreview],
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
    'lantern-config': LanternConfig;
    'lantern-modal': LanternModal;
    'lantern-input': LanternInput;
    'lantern-filters': LanternFilters;
    'lantern-results': LanternResults;
    'lantern-preview': LanternPreview;
  }
}
