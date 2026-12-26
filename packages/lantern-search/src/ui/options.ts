// The search options a site can set on the components. The others are the components' own: how many
// pages and sections are drawn, and the counts on the chips.
import type { SearchOptions } from '../search';

const ALLOWED = [
  'match',
  'whole',
  'typos',
  'exactAccents',
  'fields',
  'filterFields',
  'synonyms',
  'boosts',
] as const;

/** Options of `createSearch` that the components take. See the README for what each one does. */
export type ComponentOptions = Pick<SearchOptions, (typeof ALLOWED)[number]>;

// The chips filter on the section, and a site with versions on the version.
const FILTER_FIELDS = ['section', 'version'];

/** What to give `createSearch` for the options of a site. Throws on one the components do not
 * take. The library checks the values. */
export function searchOptions(given: ComponentOptions): ComponentOptions {
  for (const name of Object.keys(given)) {
    if (!(ALLOWED as readonly string[]).includes(name)) {
      throw new TypeError(
        `lantern-search: the components do not take the option "${name}". They take: ${ALLOWED.join(', ')}`,
      );
    }
  }
  const { filterFields, ...others } = given;
  if (!filterFields) return others;
  return { ...others, filterFields: [...new Set([...FILTER_FIELDS, ...filterFields])] };
}
