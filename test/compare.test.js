'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const { compare, createChecker } = require('../compare.js');

test('translated text and reordered variables pass', () => {
  assert.deepEqual(compare(
    { a: 'Hi {name}, {{ count }} messages' },
    { a: '{{count}} mesajın var, {name}' }
  ), []);
});

test('missing and extra subtrees are reported once', () => {
  assert.deepEqual(compare({ a: { b: 'b' } }, { c: { d: 'd' } }), [
    { path: '/a', code: 'missing' }, { path: '/c', code: 'extra' }
  ]);
});

test('single and double braces are distinct', () => {
  assert.deepEqual(compare({ k: '{{x}}' }, { k: '{x}' }), [
    { path: '/k', code: 'placeholder', expected: ['{{x}}'], actual: ['{x}'] }
  ]);
});

test('repeated Unicode placeholders retain their count', () => {
  assert.deepEqual(compare({ k: '{kişi} {kişi}' }, { k: '{kişi}' })[0].expected,
    ['{kişi}', '{kişi}']);
});

test('a blank translation produces one finding even when it loses a variable', () => {
  assert.deepEqual(compare({ a: '{x}', b: '' }, { a: '\t ', b: '' }),
    [{ path: '/a', code: 'blank' }]);
});

test('object replaced by a string', () => {
  assert.deepEqual(compare({ a: { b: 'x' } }, { a: 'x' }), [{ path: '/a', code: 'type' }]);
});

test('paths distinguish dots, slashes, tildes and empty keys', () => {
  const paths = compare({ 'a.b': 'x', a: { b: 'x' }, 'x/y~z': 'x', '': 'x' }, { a: {} });
  assert.deepEqual(paths.map(i => i.path), ['/', '/a/b', '/a.b', '/x~1y~0z']);
});

test('object prototype names are ordinary keys', () => {
  const source = JSON.parse('{"constructor":"a","__proto__":"b","toString":"c"}');
  assert.equal(compare(source, {}).length, 3);
});

test('rejects non-string leaves even under an extra subtree', () => {
  for (const value of [false, 12, [], null]) {
    assert.throws(() => compare({}, { b: { c: value } }), /target \/b\/c/);
  }
  assert.throws(() => compare('a', {}), /source/);
});

function cli(...args) {
  const result = spawnSync(process.execPath, ['cli.js', ...args], {
    encoding: 'utf8', cwd: join(__dirname, '..')
  });
  assert.ifError(result.error);
  return result;
}

test('CLI exits 0 on compatible files', () => {
  const r = cli('examples/en.json', 'examples/tr.json');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Issues: 0/);
});

test('CLI exits 1 with machine-readable findings', () => {
  const r = cli('--json', 'examples/en.json', 'examples/tr-broken.json');
  assert.equal(r.status, 1);
  assert.deepEqual(JSON.parse(r.stdout).issues.map(i => i.code),
    ['placeholder', 'blank', 'missing', 'extra']);
});

test('CLI distinguishes usage and input errors from findings', () => {
  assert.equal(cli().status, 2);
  const r = cli('--json', 'cli.js', 'examples/tr.json');
  assert.equal(r.status, 2);
  assert.match(JSON.parse(r.stdout).error, /Invalid JSON/);
  assert.equal(cli('examples/en.json', 'absent.json').status, 2);
});

test('single-target JSON keeps its original shape', () => {
  const r = cli('--json', 'examples/en.json', 'examples/tr.json');
  assert.deepEqual(JSON.parse(r.stdout), { issues: [] });
});

test('multiple matching targets exit 0 and identify each file in text output', () => {
  const r = cli('examples/en.json', 'examples/tr.json', 'examples/fr.json');
  assert.equal(r.status, 0);
  assert.equal(r.stdout.trim(), [
    '"examples/tr.json"', 'Issues: 0', '"examples/fr.json"', 'Issues: 0'
  ].join('\n'));
});

test('batch text keeps unreadable file errors separate from valid reports', () => {
  const r = cli('examples/en.json', 'absent.json', 'examples/fr.json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^"absent\.json"\n/);
  assert.equal(r.stdout.trim(), '"examples/fr.json"\nIssues: 0');
});

test('batch JSON keeps input order and findings even if the last file matches', () => {
  const r = cli('--json', 'examples/en.json', 'examples/tr-broken.json', 'examples/tr.json');
  assert.equal(r.status, 1);
  const { results } = JSON.parse(r.stdout);
  assert.deepEqual(results.map(item => [item.file, item.issues.length]), [
    ['examples/tr-broken.json', 4], ['examples/tr.json', 0]
  ]);
});

test('target errors take precedence and do not prevent later comparisons', () => {
  const r = cli('--json', 'examples/en.json', 'cli.js', 'examples/tr-broken.json', 'examples/tr.json');
  assert.equal(r.status, 2);
  const { results } = JSON.parse(r.stdout);
  assert.equal(results[0].file, 'cli.js');
  assert.match(results[0].error, /Invalid JSON/);
  assert.equal(results[1].issues.length, 4);
  assert.deepEqual(results[2].issues, []);
});

test('an invalid source stops the batch with one error', () => {
  const r = cli('--json', 'package.json', 'examples/tr.json', 'absent.json');
  assert.equal(r.status, 2);
  const output = JSON.parse(r.stdout);
  assert.match(output.error, /source \/private/);
  assert.equal(output.results, undefined);
});

test('allowExtra matches exact escaped paths and leaves siblings visible', () => {
  const target = { cart: { 'tax/~': 'KDV', tax: 'Tax', taxRate: '20' }, tax: 'Other' };
  const options = { allowExtra: ['/cart/tax~1~0', '/cart/tax'] };
  assert.deepEqual(compare({ cart: {} }, target, options), [
    { path: '/cart/taxRate', code: 'extra' }, { path: '/tax', code: 'extra' }
  ]);
});

test('allowExtra never masks required keys, value problems or invalid subtrees', () => {
  const check = createChecker({ a: 'A', b: 'B', c: '{x}', d: {} },
    { allowExtra: ['/a', '/b', '/c', '/d', '/local'] });
  const target = { b: ' ', c: '{y}', d: 'D', local: { tax: 'KDV' } };
  assert.deepEqual(check(target).map(i => i.code), ['missing', 'blank', 'placeholder', 'type']);
  assert.throws(() => check({ local: { tax: 1 } }), /target \/local\/tax/);
});

test('checker copies the allow list and rejects malformed pointers', () => {
  const allowExtra = ['/local'];
  const check = createChecker({}, { allowExtra });
  allowExtra.length = 0;
  assert.deepEqual(check({ local: 'OK' }), []);
  for (const bad of ['one', [null], [''], ['local'], ['/a~'], ['/a~2']]) {
    assert.throws(() => createChecker({}, { allowExtra: bad }), /allowExtra/);
  }
});

test('CLI reports extras by default and allows repeated paths across targets', () => {
  const files = ['examples/en.json', 'examples/tr-local.json', 'examples/fr.json'];
  const strict = cli('--json', ...files);
  assert.equal(strict.status, 1);
  assert.deepEqual(JSON.parse(strict.stdout).results[0].issues.map(i => i.path),
    ['/cart/tax', '/currency']);
  const allowed = cli('--allow-extra', '/cart/tax', '--json', ...files, '--allow-extra', '/currency');
  assert.equal(allowed.status, 0);
  assert.deepEqual(JSON.parse(allowed.stdout).results, files.slice(1).map(file => ({ file, issues: [] })));
});

test('CLI keeps unrelated findings and rejects missing or invalid paths', () => {
  const files = ['examples/en.json', 'examples/tr-broken.json'];
  const r = cli('--allow-extra', '/old', ...files);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /Issues: 3/);
  assert.doesNotMatch(r.stdout, /extra "/);
  for (const args of [[], ['old'], ['/old~7']]) {
    const invalid = cli('--json', ...files, '--allow-extra', ...args);
    assert.equal(invalid.status, 2);
    assert.match(JSON.parse(invalid.stdout).error, /allow-extra|allowExtra/);
  }
});
