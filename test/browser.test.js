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

// Exercise the actual input, picker and button handlers with in-memory files.
function editorPage() {
  const page = loadPage();
  const elements = {};
  page.document = {
    createElement(tag) {
      return {
        tag, dataset: {}, children: [],
        append(...nodes) { this.children.push(...nodes); },
        setAttribute(key, value) { this[key] = value; }
      };
    },
    getElementById(id) {
      return elements[id] ??= {
        value: '', options: [], dataset: {}, selectedIndex: 0, children: [],
        add(option) { this.options.push(option); },
        append(...nodes) { this.children.push(...nodes); },
        replaceChildren() { this.children = []; this.options = []; this.selectedIndex = 0; },
        focus() { page.document.activeElement = this; },
        scrollIntoView() {}
      };
    }
  };
  page.window = new EventTarget();
  page.Option = class { constructor(text, value) { this.text = text; this.value = value; } };
  const prompts = [];
  page.confirm = message => { prompts.push(message); return false; };
  page.downloadJson = () => {};
  page.startPage();
  const get = page.document.getElementById;
  return {
    get, prompts, page,
    edit(text) { get('target').value = text; get('target').oninput(); },
    select(index) { get('targetIndex').selectedIndex = index; get('targetIndex').onchange(); },
    async pick(id, ...texts) {
      const input = get(id + 'File');
      input.files = texts.map(text => ({ name: 'same.json', text: async () => text }));
      await input.onchange();
    }
  };
}

function links(node) {
  return node.tag === 'a' ? [node] : (node.children || []).flatMap(links);
}

function copyButtons(node) {
  return node.className === 'copy-finding' ? [node] : (node.children || []).flatMap(copyButtons);
}

test('copy one filtered finding with its original file position and escaped key only', async () => {
  const { get, page, pick } = editorPage();
  let copied;
  page.navigator = { clipboard: { writeText: async text => { copied = text; } } };
  await pick('source', '{"a/b~":"Hello {name}","other":"X"}');
  await pick('target', '{"a/b~":"{name}","other":"OK"}', '{"a/b~":"private {isim}"}');
  get('run').onclick();
  get('problemsOnly').checked = true;
  get('problemsOnly').onchange();
  const buttons = copyButtons(get('issues'));
  assert.equal(buttons.length, 2);
  await buttons[0].onclick();
  assert.deepEqual(JSON.parse(copied), {
    file: 'same.json', position: 2, code: 'placeholder', path: '/a~1b~0',
    expected: ['{name}'], actual: ['{isim}']
  });
  assert.equal(get('targetIndex').selectedIndex, 0);
  assert.equal(get('download').hidden, false);
});

test('single-file copies identify the target and pasted input does not invent a file name', async () => {
  const { get, page, pick, edit } = editorPage();
  let copied;
  page.navigator = { clipboard: { writeText: async text => { copied = JSON.parse(text); } } };
  await pick('source', '{}');
  edit('{"a":"private"}');
  get('run').onclick();
  await copyButtons(get('issues'))[0].onclick();
  assert.deepEqual(copied, {code:'extra', path:'/a'});
  page.confirm = () => true;
  await pick('target', '{"a":"private"}');
  get('run').onclick();
  await copyButtons(get('issues'))[0].onclick();
  assert.deepEqual(copied, {file:'same.json', code:'extra', path:'/a'});
});

test('finding type filters single results and keeps the complete download', () => {
  const { get, page } = editorPage();
  get('sample').onclick();
  const type = get('findingType');
  assert.equal(get('reportFilters').hidden, false);
  assert.equal(get('batchFilter').hidden, true);
  assert.deepEqual(type.options.map(option => option.value).sort(),
    ['blank', 'extra', 'missing', 'placeholder', 'type']);
  const rows = get('issues').children;
  type.value = 'placeholder';
  type.onchange();
  const shown = rows.filter(row => !row.hidden);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].children[1].textContent, '/cart/items');
  assert.match(get('visibleCount').textContent, /1 \/ 4/);
  let saved;
  page.downloadJson = (_, text) => { saved = JSON.parse(text); };
  get('download').onclick();
  assert.equal(saved.issues.length, 4);
  type.value = 'type';
  type.onchange();
  assert.ok(rows.every(row => row.hidden));
  assert.match(get('visibleCount').textContent, /eşleşen bulgu yok/i);
  type.value = '';
  type.onchange();
  assert.ok(rows.every(row => !row.hidden));
  assert.equal(get('visibleCount').textContent, '');
});

test('batch type filter keeps file errors, original positions, expansion and full export', async () => {
  const { get, pick, page } = editorPage();
  await pick('source', '{"x":"X","y":"Y"}');
  await pick('target', '{"x":"X","y":"Y"}', '{}', '{"x":""}', '{bad');
  get('run').onclick();
  const rows = get('issues').children;
  const details = rows[2].children[0];
  details.open = false;
  let saved;
  page.downloadJson = (_, text) => { saved = text; };
  get('download').onclick();
  const original = saved;
  get('problemsOnly').checked = true;
  const type = get('findingType');
  type.value = 'blank';
  type.onchange();
  assert.deepEqual(rows.map(row => row.hidden), [true, true, false, false]);
  assert.match(details.children[0].textContent, /1 \/ 2/);
  assert.equal(details.open, false);
  const matching = details.children[1].children.filter(row => !row.hidden);
  assert.equal(matching.length, 1);
  links(matching[0])[0].onclick({ preventDefault() {} });
  assert.equal(get('targetIndex').selectedIndex, 2);
  type.value = 'extra';
  type.onchange();
  assert.deepEqual(rows.map(row => row.hidden), [true, true, true, false]);
  assert.match(get('visibleCount').textContent, /eşleşen bulgu yok/i);
  saved = null;
  get('download').onclick();
  assert.equal(saved, original);
  type.value = '';
  type.onchange();
  assert.deepEqual(rows.map(row => row.hidden), [true, false, false, false]);
  assert.equal(details.open, false);
  assert.equal(details.children[0].textContent, '3. same.json · 2 sorun');
});

test('type selection survives edits and resets for a replacement target', async () => {
  const { get, pick, edit, page } = editorPage();
  await pick('source', '{"x":"X"}');
  await pick('target', '{}');
  get('run').onclick();
  const type = get('findingType');
  type.value = 'missing';
  type.onchange();
  edit('{"x":""}');
  assert.equal(get('reportFilters').hidden, true);
  get('run').onclick();
  assert.equal(type.value, 'missing');
  assert.equal(get('issues').children[0].hidden, true);
  page.confirm = () => true;
  await pick('target', '{"x":""}');
  get('run').onclick();
  assert.equal(type.value, '');
  assert.equal(get('issues').children[0].hidden, false);
});

test('filter keeps errors and original file positions without changing the full report', async () => {
  const { get, pick, page } = editorPage();
  await pick('source', '{"x":"X"}');
  await pick('target', '{"x":"OK"}', '{}', '{broken', '{"x":"OK"}');
  get('run').onclick();
  const rows = get('issues').children;
  const summary = get('summary').textContent;
  let report;
  page.downloadJson = (_, text) => { report = text; };
  get('download').onclick();
  const original = report;
  assert.equal(JSON.parse(original).results.length, 4);
  assert.equal(get('batchFilter').hidden, false);
  get('problemsOnly').checked = true;
  get('problemsOnly').onchange();
  assert.deepEqual(rows.map(row => row.hidden), [true, false, false, true]);
  assert.match(get('visibleCount').textContent, /2 \/ 4/);
  assert.equal(get('summary').textContent, summary);
  links(rows[2])[0].onclick({ preventDefault() {} });
  assert.equal(get('targetIndex').selectedIndex, 2);
  assert.equal(get('target').value, '{broken');
  report = null;
  get('download').onclick();
  assert.equal(report, original);
  get('problemsOnly').checked = false;
  get('problemsOnly').onchange();
  assert.ok(rows.every(row => !row.hidden));
});

test('filter handles a clean recheck and resets on replacement or single-file checks', async () => {
  const { get, pick, edit, page } = editorPage();
  await pick('source', '{"x":"X"}');
  await pick('target', '{}', '{"x":"OK"}');
  get('run').onclick();
  get('problemsOnly').checked = true;
  get('problemsOnly').onchange();
  edit('{"x":"fixed"}');
  assert.equal(get('batchFilter').hidden, true);
  get('run').onclick();
  assert.equal(get('problemsOnly').checked, true);
  assert.match(get('visibleCount').textContent, /Sorunlu dosya yok/);
  assert.ok(get('issues').children.every(row => row.hidden));
  page.confirm = () => true;
  await pick('target', '{}', '{}');
  get('run').onclick();
  assert.equal(get('problemsOnly').checked, false);
  assert.ok(get('issues').children.every(row => !row.hidden));
  await pick('target', '{}');
  get('run').onclick();
  assert.equal(get('batchFilter').hidden, true);
});

test('batch paths focus the correct same-name draft without invalidating the report', async () => {
  const { get, edit, pick, select, page, prompts } = editorPage();
  await pick('source', '{"menu/a~b":"Home"}');
  await pick('target', '{}', '{}');
  select(1);
  edit('{"menu/a~b":""}');
  select(0);
  get('run').onclick();
  const actions = links(get('issues'));
  assert.equal(actions.length, 2);
  assert.equal(actions[1].textContent, '/menu~1a~0b');
  assert.match(actions[1]['aria-label'], /2\. same\.json/);
  const summary = get('summary').textContent;
  actions[1].onclick({ preventDefault() {} });
  assert.equal(get('targetIndex').selectedIndex, 1);
  assert.equal(get('target').value, '{"menu/a~b":""}');
  assert.equal(page.document.activeElement, get('target'));
  assert.equal(get('summary').textContent, summary);
  assert.equal(get('download').hidden, false);
  actions[0].onclick({ preventDefault() {} });
  assert.equal(get('target').value, '{}');
  assert.deepEqual(prompts, []);
  edit('{"menu/a~b":"Ana sayfa"}');
  assert.equal(links(get('issues')).length, 0);
});

test('a malformed batch target is reachable even when it has no key path', async () => {
  const { get, pick } = editorPage();
  await pick('source', '{}');
  await pick('target', '{}', '{broken');
  get('run').onclick();
  const actions = links(get('issues'));
  assert.equal(actions.length, 1);
  actions[0].onclick({ preventDefault() {} });
  assert.equal(get('target').value, '{broken');
  assert.equal(get('targetIndex').selectedIndex, 1);
});

test('a stale result cannot navigate a replacement batch with the same filenames', async () => {
  const { get, pick } = editorPage();
  await pick('source', '{"x":"X"}');
  await pick('target', '{}', '{}');
  get('run').onclick();
  const stale = links(get('issues'))[1];
  await pick('target', '{"x":"new"}', '{}');
  get('run').onclick();
  stale.onclick({ preventDefault() {} });
  assert.equal(get('targetIndex').selectedIndex, 0);
  assert.equal(get('target').value, '{"x":"new"}');
  assert.equal(links(get('issues')).length, 1);
});

test('cancel protects pasted text on clear, sample and file replacement', async () => {
  const { get, edit, prompts, pick, page } = editorPage();
  edit('{"a":"Taslak"}');
  get('clear').onclick();
  get('sample').onclick();
  await pick('target', '{}');
  assert.equal(prompts.length, 3);
  assert.ok(prompts.every(message => /indirilmemiş/i.test(message)));
  assert.equal(get('target').value, '{"a":"Taslak"}');
  page.confirm = () => true;
  get('clear').onclick();
  assert.equal(get('target').value, '');
});

test('saving one same-name file protects the other even when it is not selected', async () => {
  const { get, pick, edit, select, prompts } = editorPage();
  await pick('target', '{}', '{}');
  edit('{"a":"one"}');
  select(1);
  edit('{"b":"two"}');
  get('clear').onclick();
  assert.match(prompts[0], /^2 /);
  get('saveTarget').onclick();
  await pick('source', '{}');
  assert.equal(prompts.length, 1);
  await pick('target', '{"c":"replacement"}');
  assert.match(prompts[1], /^1 /);
  assert.equal(get('target').value, '{"b":"two"}');
  select(0);
  assert.equal(get('target').value, '{"a":"one"}');
  get('saveTarget').onclick();
  get('clear').onclick();
  assert.equal(prompts.length, 2);
  assert.equal(get('target').value, '');
});

test('invalid exports stay protected and reverting to original text clears the warning', async () => {
  const { get, pick, edit, prompts } = editorPage();
  await pick('target', '{\r\n}');
  edit('{broken');
  get('saveTarget').onclick();
  get('clear').onclick();
  assert.equal(prompts.length, 1);
  edit('{\n}');
  get('clear').onclick();
  assert.equal(prompts.length, 1);
  assert.equal(get('target').value, '');
});

test('leaving is guarded until the latest draft is downloaded or restored', () => {
  const { get, edit, page } = editorPage();
  const blocked = () => !page.window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  assert.equal(blocked(), false);
  edit('{"x":"first"}');
  assert.equal(blocked(), true);
  get('saveTarget').onclick();
  assert.equal(blocked(), false);
  edit('{"x":"second"}');
  assert.equal(blocked(), true);
  edit('{"x":"first"}');
  assert.equal(blocked(), false);
});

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

test('translation copy preserves editor formatting, key order, escapes and Unicode', () => {
  const { translationCopy } = loadPage();
  const text = '{\n  "10": "İçerik 🌍",\n  "1": "\\u0130",\n  "nested": {"a": ""}\n}\n';
  const copy = translationCopy('\uFEFF' + text, 'tr.TR.JSON');
  assert.equal(copy.text, text);
  assert.equal(copy.filename, 'tr.TR-edited.json');
  assert.equal(translationCopy('{}').filename, 'ceviri-edited.json');
});

test('translation export distinguishes same-name batch items and sanitizes filenames', () => {
  const { translationCopy } = loadPage();
  const a = translationCopy('{"x":"bir"}', 'dil.json', 1);
  const b = translationCopy('{"x":"iki"}', 'dil.json', 2);
  assert.equal(a.filename, 'dil-1-edited.json');
  assert.equal(b.filename, 'dil-2-edited.json');
  assert.equal(b.text, '{"x":"iki"}');
  assert.doesNotMatch(translationCopy('{}', '../a\\b:\u202E.json').filename, /[/\\:\u202E]|^\./);
});

test('translation export rejects malformed or unsupported targets without echoing values', () => {
  const { translationCopy } = loadPage();
  for (const input of ['', '{private', '[]', 'null', '{"a":true}', '{"n":{"x":[]}}']) {
    assert.throws(() => translationCopy(input), error =>
      error.message.includes('Çeviri') && !error.message.includes('private'));
  }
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

test('browser exceptions match exact escaped paths and leave other findings visible', () => {
  const { checkText } = loadPage();
  const source = '{"label":"{name}","required":"Yes"}';
  const target = '{"label":"{wrong}","a/b~":"extra","a/b~2":"another"}';
  const allowed = ['/a~1b~0', '/label', '/required'];
  const issues = checkText(source, target, allowed);
  assert.deepEqual(Array.from(issues, i => [i.code, i.path]), [
    ['extra', '/a~1b~02'], ['placeholder', '/label'], ['missing', '/required']
  ]);
  assert.equal(checkText(source, target).length, 4);
});

test('browser applies one allow list across all targets and still validates extra objects', () => {
  const { checkTargets } = loadPage();
  const targets = [
    { file: 'a.json', text: '{"local":{"x":"A"}}' },
    { file: 'b.json', text: '{"local":"B","other":"C"}' },
    { file: 'c.json', text: '{"local":{"x":false}}' }
  ];
  const { results } = checkTargets('{}', targets, ['/local']);
  assert.equal(results[0].issues.length, 0);
  assert.deepEqual(Array.from(results[1].issues, i => i.path), ['/other']);
  assert.match(results[2].error, /Çeviri.*\/local\/x/);
  assert.equal(checkTargets('{}', targets, []).results[0].issues.length, 1);
});

test('browser can allow both local example keys without modifying either input', () => {
  const { checkText } = loadPage();
  const source = read('examples/en.json');
  const target = read('examples/tr-local.json');
  assert.equal(checkText(source, target, ['/cart/tax', '/currency']).length, 0);
  assert.equal(checkText(source, target).length, 2);
});
