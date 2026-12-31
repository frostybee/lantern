import { IdAttributePlugin } from '@11ty/eleventy';

import lanternoIndex from './lanterno-index.js';

export default function (eleventyConfig) {
  // Gives every heading an id. The search index has a document for each heading with one.
  eleventyConfig.addPlugin(IdAttributePlugin);
  eleventyConfig.addPlugin(lanternoIndex);
}

export const config = {
  dir: { input: 'content', includes: '../_includes', output: '_site' },
};
