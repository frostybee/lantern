// What the elements share: finding the search of their instance, and reading its settings from
// attributes and properties.
import type { Filters, LanguageData, SearchDocument } from '../search';
import {
  DEFAULT_SETTINGS,
  type SearchController,
  type Settings,
  controllerFor,
} from './controller';
import type { ComponentOptions } from './options';
import css from './styles.css';

let sheet: CSSStyleSheet | undefined;

/** The style sheet of the components, one object shared by every shadow root. */
export function styleSheet(): CSSStyleSheet {
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
  }
  return sheet;
}

/** An element that belongs to an instance. Elements with the same `instance` share one search. */
export class InstanceElement extends HTMLElement {
  /** The search of the instance. Set once the element is in a page: when a page that has the
   * element already loads the components, the element is told of its attributes before that. */
  protected controller!: SearchController;
  protected attached = false;

  /** The name of the instance. Leave it out on a page with one search. */
  get instance(): string {
    return this.getAttribute('instance') || 'default';
  }
  set instance(name: string) {
    this.setAttribute('instance', name);
  }

  connectedCallback(): void {
    this.controller = controllerFor(this.instance);
    this.attached = true;
  }
}

// Attributes that are text, with the setting each one gives.
const TEXT = {
  src: 'src',
  prepared: 'prepared',
  lang: 'lang',
  stemmer: 'stemmer',
  'storage-key': 'storageKey',
  'query-param': 'queryParam',
} as const;
// Attributes that hold JSON.
const JSON_ATTRIBUTES = ['filters', 'options', 'strings', 'plural-languages'] as const;

type TextSetting = (typeof TEXT)[keyof typeof TEXT];

/** An element that holds the settings of its instance: `<lantern-modal>` and `<lantern-config>`.
 *
 * Attributes: `src`, `prepared`, `lang`, `stemmer`, `filters` (JSON), `options` (JSON), `strings` (JSON),
 * `plural-languages` (JSON), `storage-key`, `query-param` and `instance`. Without `lang`, the language of the page
 * around the element is used. A property of the same name, in camel case, wins over its attribute. */
export class SettingsElement extends InstanceElement {
  static observedAttributes: string[] = [...Object.keys(TEXT), ...JSON_ATTRIBUTES];

  private given: Partial<Record<string, unknown>> = {};
  private parsed = new Map<string, { raw: string; value: unknown }>();
  private scheduled = false;

  override connectedCallback(): void {
    super.connectedCallback();
    this.controller.configure(this.readSettings());
  }

  attributeChangedCallback(): void {
    this.applySettings();
  }

  // Several attributes set one after the other are applied together.
  private applySettings(): void {
    if (!this.attached || this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (this.isConnected) this.controller.configure(this.readSettings());
    });
  }

  // The same text gives the same object, so that the controller sees no change in it.
  private json(name: string): unknown {
    const raw = this.getAttribute(name);
    if (raw === null) return undefined;
    const before = this.parsed.get(name);
    if (before?.raw === raw) return before.value;
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      console.error(`lantern-search: the "${name}" attribute is not JSON: ${raw}`);
    }
    this.parsed.set(name, { raw, value });
    return value;
  }

  private setting<T>(name: string, attribute: () => T | undefined): T | undefined {
    return name in this.given ? (this.given[name] as T) : attribute();
  }

  // Every setting, so that one whose attribute was removed goes back to its default.
  private readSettings(): Settings {
    const settings: Settings = { ...DEFAULT_SETTINGS };
    for (const [attribute, name] of Object.entries(TEXT) as [string, TextSetting][]) {
      const value = this.getAttribute(attribute);
      if (value !== null) settings[name] = value;
    }
    // The language of the page, when the element has none of its own.
    if (!this.hasAttribute('lang')) settings.lang = this.closest<HTMLElement>('[lang]')?.lang ?? '';
    settings.filters = this.filters ?? DEFAULT_SETTINGS.filters;
    settings.options = this.options ?? DEFAULT_SETTINGS.options;

    const { strings, pluralLanguages } = this;
    if (strings || pluralLanguages) {
      // The same two objects give the same settings, so that the controller sees no change.
      const key = 'string settings';
      const before = this.parsed.get(key)?.value as Settings['strings'] | undefined;
      const same = before?.strings === strings && before?.pluralLanguages === pluralLanguages;
      settings.strings = same && before ? before : { strings, pluralLanguages };
      this.parsed.set(key, { raw: '', value: settings.strings });
    }
    settings.documents = this.documents;
    settings.languageData = this.languageData;
    return settings;
  }

  private give(name: string, value: unknown): void {
    this.given[name] = value;
    this.applySettings();
  }

  /** The address of the search index. */
  get src(): string {
    return this.getAttribute('src') ?? '';
  }
  set src(value: string) {
    this.setAttribute('src', value);
  }

  /** The address of a prepared index, which is searched in place of the documents of `src`. */
  get prepared(): string {
    return this.getAttribute('prepared') ?? '';
  }
  set prepared(value: string) {
    this.setAttribute('prepared', value);
  }

  /** The address of the stemmer module of the language. */
  get stemmer(): string {
    return this.getAttribute('stemmer') ?? '';
  }
  set stemmer(value: string) {
    this.setAttribute('stemmer', value);
  }

  /** Where the recent searches are kept in `localStorage`. */
  get storageKey(): string {
    return this.getAttribute('storage-key') ?? '';
  }
  set storageKey(value: string) {
    this.setAttribute('storage-key', value);
  }

  /** The URL parameter that result links carry the query in, such as "q". */
  get queryParam(): string {
    return this.getAttribute('query-param') ?? '';
  }
  set queryParam(value: string) {
    this.setAttribute('query-param', value);
  }

  /** What every search is limited to, such as `{ version: [''] }`. */
  get filters(): Filters | undefined {
    return this.setting('filters', () => this.json('filters') as Filters | undefined);
  }
  set filters(value: Filters | undefined) {
    this.give('filters', value);
  }

  /** How the search matches and which fields it reads, such as `{ typos: false }`. */
  get options(): ComponentOptions | undefined {
    return this.setting('options', () => this.json('options') as ComponentOptions | undefined);
  }
  set options(value: ComponentOptions | undefined) {
    this.give('options', value);
  }

  /** The text of the components, by key. A key that is left out is shown in English. */
  get strings(): Record<string, string> | undefined {
    return this.setting('strings', () => this.json('strings') as Record<string, string>);
  }
  set strings(value: Record<string, string> | undefined) {
    this.give('strings', value);
  }

  /** For a plural key, the language whose rules choose its form, when it is not the page's. */
  get pluralLanguages(): Record<string, string> | undefined {
    return this.setting(
      'pluralLanguages',
      () => this.json('plural-languages') as Record<string, string>,
    );
  }
  set pluralLanguages(value: Record<string, string> | undefined) {
    this.give('pluralLanguages', value);
  }

  /** The documents themselves, for a site that has them in memory. `src` is then not read. */
  get documents(): SearchDocument[] | undefined {
    return this.given['documents'] as SearchDocument[] | undefined;
  }
  set documents(value: SearchDocument[] | undefined) {
    this.give('documents', value);
  }

  /** The stemmer and the stop words themselves, for a site that has loaded them. `stemmer` is then
   * not read. */
  get languageData(): LanguageData | undefined {
    return this.given['languageData'] as LanguageData | undefined;
  }
  set languageData(value: LanguageData | undefined) {
    this.give('languageData', value);
  }
}
