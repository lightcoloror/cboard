'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');

// Resolve the parser and visitor keys through the Babel installation used by CRA.
const babelRequire = createRequire(require.resolve('@babel/core'));
const { parse } = babelRequire('@babel/parser');
const { VISITOR_KEYS } = babelRequire('@babel/types');

const root = path.resolve(__dirname, '..');
const sourceFile = /\.(?:js|jsx|cjs|mjs)$/;
const relativeRequest = /^\.{1,2}(?:\/|$)/;
const webExtensions = ['.web.js', '.mjs', '.js', '.json', '.web.jsx', '.jsx', '.web.ts', '.ts', '.web.tsx', '.tsx'];
const scriptExtensions = ['.js', '.json', '.node', '.cjs', '.mjs', '.jsx'];

function repoPath(file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function isFile(file) {
  return fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true;
}

function resolveLocal(importer, request) {
  const target = path.resolve(path.dirname(path.join(root, importer)), request);
  const extensions = importer.startsWith('src/') ? webExtensions : scriptExtensions;
  if (isFile(target)) return { file: repoPath(target) };
  const candidates = [];

  if (!request.endsWith('/')) {
    candidates.push(...extensions.map(extension => target + extension));
  }
  const direct = candidates.find(isFile);
  if (direct) return { file: repoPath(direct) };
  candidates.length = 0;

  const manifest = path.join(target, 'package.json');
  if (isFile(manifest)) {
    const { main, module: moduleEntry } = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    const entry = importer.startsWith('src/') ? moduleEntry || main : main;
    if (typeof entry === 'string' && entry) {
      const entryFile = path.resolve(target, entry);
      candidates.push(entryFile, ...extensions.map(extension => entryFile + extension));
      candidates.push(...extensions.map(extension => path.join(entryFile, 'index' + extension)));
    }
  }
  candidates.push(...extensions.map(extension => path.join(target, 'index' + extension)));

  const file = candidates.find(isFile);
  return file && {
    file: repoPath(file),
    manifest: isFile(manifest) && repoPath(manifest)
  };
}

function staticRequest(node) {
  switch (node.type) {
    case 'ImportDeclaration':
    case 'ExportNamedDeclaration':
    case 'ExportAllDeclaration':
    case 'ImportExpression':
      return node.source;
    case 'CallExpression':
      if (node.callee.type === 'Import' || (
        node.callee.type === 'Identifier' && node.callee.name === 'require'
      )) return node.arguments[0];
      break;
  }
  return undefined;
}

function walk(node, visit) {
  if (!node) return;
  visit(node);
  for (const key of VISITOR_KEYS[node.type] || []) {
    const child = node[key];
    if (Array.isArray(child)) {
      for (const item of child) walk(item, visit);
    } else {
      walk(child, visit);
    }
  }
}

function main() {
  const tracked = new Set(execFileSync('git', ['ls-files', '-z'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024
  }).split('\0').filter(Boolean));
  const sources = [...tracked].filter(file => /^(?:src|scripts)\//.test(file) &&
    sourceFile.test(file));
  const failures = new Set();

  const { scripts } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  for (const [name, command] of Object.entries(scripts || {})) {
    const entry = /^node\s+(?:\.\/)?(scripts\/[^\s]+\.(?:js|jsx|cjs|mjs))(?=\s|$)/.exec(command)?.[1];
    if (entry && (!tracked.has(entry) || !isFile(path.join(root, entry)))) {
      failures.add(`${tracked.has(entry) ? 'missing  ' : 'untracked'}  package.json scripts.${name} -> ${entry}`);
    }
  }

  for (const file of sources) {
    try {
      const ast = parse(fs.readFileSync(path.join(root, file), 'utf8'), {
        sourceType: 'unambiguous',
        plugins: ['jsx']
      });
      walk(ast, node => {
        const literal = staticRequest(node);
        const request = literal?.type === 'StringLiteral' ? literal.value :
          literal?.type === 'TemplateLiteral' && literal.expressions.length === 0
            ? literal.quasis[0].value.cooked : '';
        if (!request || !relativeRequest.test(request)) return;

        const location = file + ':' + node.loc.start.line;
        const dependency = resolveLocal(file, request);
        if (!dependency) {
          failures.add(`missing    ${location} -> ${request}`);
          return;
        }
        for (const target of [dependency.file, dependency.manifest]) {
          if (target && !tracked.has(target)) {
            failures.add(`untracked  ${location} -> ${request} -> ${target}`);
          }
        }
      });
    } catch (error) {
      failures.add(`scan error ${file}: ${error.reasonCode || error.code || error.name}`);
    }
  }

  if (failures.size) {
    console.error('Commit closure failed:\n' + [...failures].sort().join('\n'));
    process.exitCode = 1;
  } else {
    console.log(`Commit closure passed (${sources.length} tracked JavaScript files).`);
  }
}

main();
