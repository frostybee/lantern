// The documents of a site, as the ranking reads them.
import type { SearchDocument, SiteIndex } from './types';

/** Divides the documents of a site into its pages, by URL, and its headings. */
export function siteIndex(documents: SearchDocument[]): SiteIndex {
  const index: SiteIndex = { pages: {}, headings: [] };
  for (const doc of documents) {
    if (doc.kind === 'heading') index.headings.push(doc);
    else index.pages[doc.url] = doc;
  }
  return index;
}

// A heading that lacks a filter field has the value of its page, so that a consumer can set a field
// on the page alone.
export function inheritFilterFields(
  documents: SearchDocument[],
  fields: readonly string[],
): SearchDocument[] {
  const { pages } = siteIndex(documents);
  return documents.map((doc) => {
    const page = doc.kind === 'heading' ? pages[doc.url.split('#')[0]] : undefined;
    const missing = page
      ? fields.filter((field) => doc[field] === undefined && page[field] !== undefined)
      : [];
    return missing.length
      ? { ...doc, ...Object.fromEntries(missing.map((field) => [field, page![field]])) }
      : doc;
  });
}
