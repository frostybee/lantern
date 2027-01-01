// The building blocks, for a site that lays out its own search page: a field, the section chips,
// the result list and the preview, each an element of its own. Blocks with the same `instance`
// share one search, whose settings are on a <lanterno-config> element.
//
// Each block has its own shadow root, and an id cannot be referred to from another one. So the
// field of <lanterno-input> is a plain search field, and not a combobox that controls the list of
// <lanterno-results> as the modal's is. Both announce the row that the arrow keys select.
import { InstanceElement, SettingsElement, styleSheet } from './elements';
import { FiltersView } from './views/filters';
import { InputView } from './views/input';
import { PreviewView } from './views/preview';
import { ResultsView } from './views/results';

interface View {
  element: HTMLElement;
  destroy(): void;
}

const navigate = (url: string) => window.location.assign(url);

abstract class BlockElement extends InstanceElement {
  private view: View | undefined;
  private release: (() => void) | undefined;

  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).adoptedStyleSheets = [styleSheet()];
  }

  protected abstract createView(): View;

  override connectedCallback(): void {
    super.connectedCallback();
    // A block on the page means that search is in use: the documents are loaded.
    this.release = this.controller.use();
    this.view = this.createView();
    this.shadowRoot!.append(this.view.element);
  }

  disconnectedCallback(): void {
    this.view?.destroy();
    this.view = undefined;
    this.release?.();
    this.shadowRoot!.replaceChildren();
  }
}

/** The search field. The arrow keys and Enter act on the result list of the instance. */
export class LanternoInput extends BlockElement {
  protected createView(): View {
    return new InputView(this.controller, { navigate });
  }
}

/** The section chips, with the number of pages the query has in each section. */
export class LanternoFilters extends BlockElement {
  protected createView(): View {
    return new FiltersView(this.controller);
  }
}

/** The result list: the recent searches, then the pages found with their matching sections. */
export class LanternoResults extends BlockElement {
  protected createView(): View {
    return new ResultsView(this.controller);
  }
}

/** The preview of the selected page. A page of blocks that has one sets `mode="full"` on its
 * <lanterno-config>, so that the list has one short row per page and the first is selected. */
export class LanternoPreview extends BlockElement {
  protected createView(): View {
    return new PreviewView(this.controller, { navigate });
  }
}

/** The settings of an instance whose search is shown by blocks. It shows nothing itself. */
export class LanternoConfig extends SettingsElement {
  static override observedAttributes = [...SettingsElement.observedAttributes, 'mode'];

  override connectedCallback(): void {
    super.connectedCallback();
    this.applyMode();
  }

  override attributeChangedCallback(): void {
    super.attributeChangedCallback();
    if (this.attached) this.applyMode();
  }

  /** "full" for a page with a preview, "normal" otherwise. */
  get mode(): 'normal' | 'full' {
    return this.getAttribute('mode') === 'full' ? 'full' : 'normal';
  }
  set mode(mode: 'normal' | 'full') {
    this.setAttribute('mode', mode);
  }

  private applyMode(): void {
    this.controller.setMode(this.mode);
  }
}
