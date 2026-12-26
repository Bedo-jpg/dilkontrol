'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { compare } = require('../compare.js');

function read(file) {
  return readFileSync(join(__dirname, '..', file), 'utf8');
}

// Run the same classic scripts in page order without CommonJS globals.
function loadPage() {
  const page = vm.createContext({});
  for (const [, file] of read('index.html').matchAll(/<script defer src="([^"]+)"/g)) {
    vm.runInContext(read(file), page, { filename: file });
  }
  return page;
}

test('browser and Node return the same findings for the broken example', () => {
  const source = read('examples/en.json');
  const target = read('examples/tr-broken.json');
  const issues = loadPage().checkText(source, target);
  assert.deepEqual(JSON.parse(JSON.stringify(issues)), compare(JSON.parse(source), JSON.parse(target)));
});

test('browser accepts BOMs and valid Unicode content', () => {
  const issues = loadPage().checkText('\uFEFF' + read('examples/en.json'), read('examples/tr.json'));
  assert.equal(issues.length, 0);
});

test('browser identifies which input needs correction without echoing malformed text', () => {
  const { checkText } = loadPage();
  assert.throws(() => checkText('{private', '{}'), /Kaynak.*JSON/);
  assert.throws(() => checkText('{}', '{private'), e =>
    e.message.includes('Çeviri') && !e.message.includes('private'));
  assert.throws(() => checkText('{"a":null}', '{}'), /Kaynak.*\/a/);
  assert.throws(() => checkText('{}', '[]'), /Çeviri/);
});

test('batch reports preserve selection order, duplicate names and single-file findings', () => {
  const { checkTargets, checkText } = loadPage();
  const source = read('examples/en.json');
  const broken = read('examples/tr-broken.json');
  const { results } = checkTargets(source, [
    { file: 'messages.json', text: broken },
    { file: 'messages.json', text: read('examples/fr.json') }
  ]);
  assert.equal(results.length, 2);
  assert.deepEqual(results[0].issues, checkText(source, broken));
  assert.equal(results[1].issues.length, 0);
  assert.ok(results.every(item => item.file === 'messages.json' && !('text' in item)));
});

test('batch isolates unreadable, empty, malformed and structurally invalid translations', () => {
  const { results } = loadPage().checkTargets('{}', [
    { file: 'unreadable.json', error: 'Dosya okunamadı.' },
    { file: 'empty.json', text: '' },
    { file: 'broken.json', text: '{private' },
    { file: 'invalid.json', text: '{"items":[]}' },
    { file: 'ok.json', text: '\uFEFF{}' }
  ]);
  assert.match(results[0].error, /okunamadı/);
  assert.match(results[1].error, /JSON/);
  assert.match(results[2].error, /JSON/);
  assert.match(results[3].error, /\/items/);
  assert.doesNotMatch(JSON.stringify(results), /private/);
  assert.equal(results[4].issues.length, 0);
});

test('batch stops on an invalid source before reading translation text', () => {
  const { checkTargets } = loadPage();
  const target = { get text() { throw new Error('unexpected access'); } };
  assert.throws(() => checkTargets('{', [target]), /Kaynak.*JSON/);
  assert.throws(() => checkTargets('[]', [target]), /Kaynak/);
});
