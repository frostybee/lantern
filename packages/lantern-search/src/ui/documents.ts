// What the address of a search index answers with.
//
// A built site answers with the list itself. A site that is still collecting its pages, such as a
// development server that reads them as they are asked for, answers with an object:
//
//   { "documents": [...], "building": true, "revision": 12 }
//
// While `building` is true the list is asked for again, and `revision` changes whenever the
// documents do, so that the index is built again only then.
import type { SearchDocument } from '../search';

export interface DocumentList {
  documents: SearchDocument[];
  /** More documents are coming: ask again. */
  building: boolean;
  /** Changes when the documents change. Always 0 for a plain list. */
  revision: number | string;
}

/** Reads the answer of a search index address. Throws when it is neither form. */
export function readDocumentList(payload: unknown): DocumentList {
  if (Array.isArray(payload)) {
    return { documents: payload as SearchDocument[], building: false, revision: 0 };
  }
  const given = payload as Partial<DocumentList> | null;
  if (!given || !Array.isArray(given.documents)) {
    throw new TypeError('lantern-search: the search index is an array, or has a "documents" array');
  }
  return {
    documents: given.documents,
    building: given.building === true,
    revision:
      typeof given.revision === 'number' || typeof given.revision === 'string' ? given.revision : 0,
  };
}
