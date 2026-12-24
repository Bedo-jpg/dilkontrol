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
