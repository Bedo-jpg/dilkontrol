#!/usr/bin/env node
'use strict';

const { readFileSync } = require('node:fs');
const { compare } = require('./compare.js');
const usage = 'Usage: node cli.js [--json] <source.json> <target.json>';

function read(path) {
  const data = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  try {
    return JSON.parse(data);
  } catch {
    throw new Error('Invalid JSON in ' + JSON.stringify(path));
  }
}

function run(args) {
  if (args.length === 1 && ['-h', '--help'].includes(args[0])) {
    console.log(usage);
    return 0;
  }
  const json = args.includes('--json');
  const files = args.filter(arg => arg !== '--json');
  try {
    if (files.length !== 2 || files.some(arg => arg.startsWith('-'))) {
      throw new Error(usage);
    }
    const issues = compare(read(files[0]), read(files[1]));
    if (json) {
      console.log(JSON.stringify({ issues }, null, 2));
    } else {
      for (const item of issues) {
        const details = item.code === 'placeholder'
          ? ' expected ' + JSON.stringify(item.expected) + ', got ' + JSON.stringify(item.actual)
          : '';
        console.log(item.code + ' ' + JSON.stringify(item.path) + details);
      }
      console.log('Issues: ' + issues.length);
    }
    return issues.length ? 1 : 0;
  } catch (error) {
    if (json) console.log(JSON.stringify({ error: error.message }));
    else console.error(JSON.stringify(error.message));
    return 2;
  }
}
process.exitCode = run(process.argv.slice(2));
