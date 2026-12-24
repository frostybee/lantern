// From the runtime tests of Sarde (internal/plugin/testdata/search/runtime.test.mjs), assertions
// unchanged.
import assert from 'node:assert/strict';
import { foldAccents } from '../../src/tokenizer/fold';
import { stemmerModule } from '../../src/tokenizer/language';

test('foldAccents folds Latin letters only', () => {
  assert.equal(foldAccents('café'), 'cafe');
  assert.equal(foldAccents('straße'), 'strasse');
  assert.equal(foldAccents('łódź'), 'lodz');
  assert.equal(foldAccents('ドキュメント'), 'ドキュメント');
  assert.equal(foldAccents('й'), 'й');
});

test('a stemmer module is requested only for a language that has one', () => {
  const available = ['en', 'no', 'pt'];
  assert.equal(stemmerModule('en', available), 'en');
  assert.equal(stemmerModule('pt-BR', available), 'pt');
  assert.equal(stemmerModule('pt_br', available), 'pt');
  assert.equal(stemmerModule('nb', available), 'no');
  assert.equal(stemmerModule('nn-NO', available), 'no');
  assert.equal(stemmerModule('ja', available), '');
  assert.equal(stemmerModule('cs', []), '');
  // A page built before the list existed: the import is attempted.
  assert.equal(stemmerModule('ja', undefined), 'ja');
});
