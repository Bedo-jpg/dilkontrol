#!/usr/bin/env node
'use strict';

const { readFileSync } = require('node:fs');
const { createChecker } = require('./compare.js');
const usage = 'Usage: node cli.js [--json] [--allow-extra /path]... <source.json> <target.json> [more-targets.json ...]';

function read(path) {
  const data = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  try {
    return JSON.parse(data);
  } catch {
    throw new Error('Invalid JSON in ' + JSON.stringify(path));
  }
}

function printResult(result) {
  if (result.error) {
    console.error(JSON.stringify(result.error));
    return;
  }
  for (const item of result.issues) {
    const details = item.code === 'placeholder'
      ? ' expected ' + JSON.stringify(item.expected) + ', got ' + JSON.stringify(item.actual)
      : '';
    console.log(item.code + ' ' + JSON.stringify(item.path) + details);
  }
  console.log('Issues: ' + result.issues.length);
}

function run(args) {
  if (args.length === 1 && ['-h', '--help'].includes(args[0])) {
    console.log(usage);
    return 0;
  }
  const json = args.includes('--json');
  try {
    const files = [];
    const allowExtra = [];
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (arg === '--json') continue;
      if (arg === '--allow-extra') {
        const path = args[++i];
        if (!path?.startsWith('/')) throw new Error('--allow-extra requires a path such as /cart/tax');
        allowExtra.push(path);
      } else if (arg.startsWith('-')) {
        throw new Error(usage);
      } else {
        files.push(arg);
      }
    }
    if (files.length < 2) throw new Error(usage);
    const [source, ...targets] = files;
    const check = createChecker(read(source), { allowExtra });
    const batch = targets.length > 1;
    const results = [];
    let status = 0;
    for (const file of targets) {
      let result;
      try {
        const issues = check(read(file));
        result = { issues };
        if (issues.length) status = Math.max(status, 1);
      } catch (error) {
        result = { error: error.message };
        status = 2;
      }
      if (json) {
        results.push(batch ? { file, ...result } : result);
      } else {
        if (batch) {
          const log = result.error ? console.error : console.log;
          log(JSON.stringify(file));
        }
        printResult(result);
      }
    }
    if (json) console.log(JSON.stringify(batch ? { results } : results[0], null, 2));
    return status;
  } catch (error) {
    if (json) console.log(JSON.stringify({ error: error.message }));
    else console.error(JSON.stringify(error.message));
    return 2;
  }
}
process.exitCode = run(process.argv.slice(2));
