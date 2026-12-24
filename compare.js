'use strict';

function isMap(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function pathOf(parent, key) {
  return parent + '/' + key.replaceAll('~', '~0').replaceAll('/', '~1');
}

function validate(value, label, path = '') {
  if (path && typeof value === 'string') return;
  if (!isMap(value)) {
    const error = new TypeError(label + ' ' + (path || '(root)') +
      (path ? ' must be a string or object' : ' must be an object'));
    error.side = label;
    error.path = path;
    throw error;
  }
  for (const [key, child] of Object.entries(value)) {
    validate(child, label, pathOf(path, key));
  }
}

function tokens(text) {
  const pattern = /(?<![\{$%])(?:\{\{\s*[\p{L}\p{N}\p{M}_.-]+\s*\}\}|\{\s*[\p{L}\p{N}\p{M}_.-]+\s*\})(?!\})/gu;
  return (text.match(pattern) || []).map(t => t.replace(/\s/g, '')).sort();
}

function createChecker(source, { allowExtra = [] } = {}) {
  if (!Array.isArray(allowExtra)) throw new TypeError('allowExtra must be an array');
  const allowed = new Set();
  for (const path of allowExtra) {
    if (typeof path !== 'string' || !path.startsWith('/') || /~(?![01])/.test(path)) {
      throw new TypeError('Each allowExtra entry must be a JSON Pointer starting with /');
    }
    allowed.add(path);
  }
  validate(source, 'source');
  return target => compareTarget(source, target, allowed);
}

function compare(source, target, options) {
  return createChecker(source, options)(target);
}

function compareTarget(source, target, allowed) {
  validate(target, 'target');
  const issues = [];
  function visit(left, right, parent) {
    const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
    for (const key of [...keys].sort()) {
      const path = pathOf(parent, key);
      if (!Object.hasOwn(right, key)) {
        issues.push({ path, code: 'missing' });
      } else if (!Object.hasOwn(left, key)) {
        if (!allowed.has(path)) issues.push({ path, code: 'extra' });
      } else if (typeof left[key] !== typeof right[key]) {
        issues.push({ path, code: 'type' });
      } else if (isMap(left[key])) {
        visit(left[key], right[key], path);
      } else if (left[key].trim() && !right[key].trim()) {
        issues.push({ path, code: 'blank' });
      } else {
        const expected = tokens(left[key]);
        const actual = tokens(right[key]);
        if (expected.join('|') !== actual.join('|')) {
          issues.push({ path, code: 'placeholder', expected, actual });
        }
      }
    }
  }
  visit(source, target, '');
  return issues;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { compare, createChecker };
}
