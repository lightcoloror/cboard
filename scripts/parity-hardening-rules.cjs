'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { parseArgs } = require('node:util');

const APP = 'src/components/App/App.component.js';
const BOARD = 'src/components/Board/Board.component.js';
const BOARD_CONTAINER = 'src/components/Board/Board.container.js';
const DRAWER = 'src/components/Board/BoardMenuDrawer.js';
const SYNC = 'src/components/Communicator/CommunicatorToolbar/SyncButton/SyncButton.js';
const EXPORT = 'src/components/Settings/Export/';
const DIALOG = 'src/components/Communicator/CommunicatorDialog/';
const RECEIVER = 'src/components/Board/CommunicationSupport/ReceiverLoopPanel.component.js';
const NOTICES = 'src/components/Notifications/';
const SPEECH = 'src/providers/SpeechProvider/';
const INTERNAL_COPY = /不含标点\s*[；;，,]?\s*不是理解程度|引号内的标点和空白|不是理解程度/u;
const OVERSEAS = /(?:blob\.core\.windows\.net|azureedge\.net|(?:youtube(?:-nocookie)?\.com|youtu\.be|googletagmanager\.com|google-analytics\.com|facebook\.(?:com|net)|twitter\.com|x\.com|linkedin\.com|instagram\.com|pinterest\.com|tiktok\.com|connect\.facebook\.net)(?![\w.-]))/i;
const UI_RULES = new Set(['RECEIVER_COPY', 'SPEECH_1_PLUS_1', 'SPEECH_ROUTE', 'NOTICE_EXIT_280']);
const OVERSEAS_SDK = /@microsoft\/applicationinsights-web|@redux-beacon\/google-analytics-gtag|FirebasePlugin(?:\?\.|\.)(?:logEvent|setUserId)/i;
const LIVE_GTAG = /\bgtag\s*\(|google-analytics-gtag|googletagmanager/i;

const name = node => node?.name ?? node?.value;
const member = node => /MemberExpression$/.test(node?.type || '') ? name(node.property) : undefined;

function* files(root) {
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const file = path.join(root, entry.name);
    if (entry.isDirectory() && !/^__(tests|mocks|snapshots)__$/.test(entry.name)) yield* files(file);
    if (entry.isFile() && !/\.(?:test|spec)\./.test(entry.name)) yield file;
  }
}

function createSource(root, read) {
  const use = createRequire(path.join(root, 'package.json'));
  const { parse } = use('@babel/parser');
  const traverse = use('@babel/traverse').default;
  const t = use('@babel/types');
  const source = file => read(path.resolve(root, file));
  const relative = file => path.relative(root, file).split(path.sep).join('/');
  const modules = new Map();

  function resolve(from, spec) {
    if (!spec.startsWith('.')) return null;
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
    return [base, base + '.js', base + '.jsx', base + '/index.js'].find(file =>
      /\.(?:js|jsx)$/.test(file) && fs.existsSync(path.join(root, file))) || null;
  }

  function visited(file) {
    if (modules.has(file)) return modules.get(file);
    const content = source(file);
    const ast = parse(content, { sourceType: 'unambiguous', plugins: ['jsx'] });
    const module = { ast, imports: new Map(), forwards: new Set(), mounted: new Set(), live: [] };
    modules.set(file, module);
    const methods = new Map();
    const roots = new Set();
    const scopes = new Set();

    traverse(ast, {
      ImportDeclaration(p) {
        const target = resolve(file, p.node.source.value);
        if (target) for (const spec of p.node.specifiers) module.imports.set(spec.local.name, target);
      },
      VariableDeclarator(p) {
        if (!t.isIdentifier(p.node.id) || !t.isCallExpression(p.node.init)) return;
        const callee = p.node.init.callee;
        const isLazy =
          (t.isIdentifier(callee, { name: 'lazy' })) ||
          (t.isMemberExpression(callee) && name(callee.object) === 'React' && name(callee.property) === 'lazy');
        if (!isLazy) return;
        let lazyTarget = null;
        p.get('init').traverse({
          CallExpression(call) {
            if (call.node.callee.type === 'Import' && t.isStringLiteral(call.node.arguments[0])) {
              lazyTarget = resolve(file, call.node.arguments[0].value);
              call.stop();
            }
          }
        });
        if (lazyTarget) module.imports.set(p.node.id.name, lazyTarget);
      },
      ExportAllDeclaration(p) {
        const target = resolve(file, p.node.source.value);
        if (target) module.forwards.add(target);
      },
      ExportNamedDeclaration(p) {
        if (p.node.source) {
          const target = resolve(file, p.node.source.value);
          if (target) module.forwards.add(target);
        }
      },
      ExportDefaultDeclaration(p) {
        // Unwrap connect/injectIntl/etc. Follow their local component argument.
        let declaration = p.get('declaration');
        while (declaration.isCallExpression() && declaration.node.arguments.length) {
          declaration = declaration.get('arguments').at(-1);
        }
        if (declaration.isFunctionDeclaration() || declaration.isFunctionExpression() || declaration.isArrowFunctionExpression()) {
          roots.add(declaration);
        } else if (declaration.isIdentifier()) {
          const binding = declaration.scope.getBinding(declaration.node.name)?.path;
          if (binding?.isImportSpecifier() || binding?.isImportDefaultSpecifier()) {
            // Resolved after all imports have been recorded.
            module.forwardName = declaration.node.name;
          } else if (binding?.isFunctionDeclaration()) {
            roots.add(binding);
          } else if (binding?.isVariableDeclarator()) {
            const init = binding.get('init');
            if (init.isFunctionExpression() || init.isArrowFunctionExpression()) roots.add(init);
          }
        }
      },
      ClassMethod(p) {
        methods.set(name(p.node.key), p);
        if (name(p.node.key) === 'render') roots.add(p);
      },
      ClassProperty(p) {
        const value = p.get('value');
        if (value.isArrowFunctionExpression()) {
          methods.set(name(p.node.key), value);
          if (name(p.node.key) === 'render') roots.add(value);
        }
      },
      FunctionDeclaration(p) {
        const id = name(p.node.id);
        if (id && /^[A-Z]/.test(id) && (p.parentPath.isProgram() || p.parentPath.isExportNamedDeclaration())) {
          // Named function components in local route wrappers.
          const basename = path.posix.basename(file).split('.')[0];
          if (id === basename) roots.add(p);
        }
      }
    });
    if (module.imports.has(module.forwardName)) module.forwards.add(module.imports.get(module.forwardName));

    function constant(p) {
      const node = p.node;
      // Evaluate literal subexpressions only. Runtime bindings require a behavioral check.
      if (t.isBooleanLiteral(node) || t.isNumericLiteral(node) || t.isStringLiteral(node) || t.isNullLiteral(node)) {
        return { known: true, value: node.value ?? null };
      }
      if (p.isUnaryExpression({ operator: '!' })) {
        const argument = constant(p.get('argument'));
        if (argument.known) return { known: true, value: !argument.value };
      }
      if (p.isLogicalExpression()) {
        const left = constant(p.get('left'));
        if (left.known && (node.operator === '&&' ? !left.value : node.operator === '||' ? left.value : left.value != null)) return left;
      }
      return { known: false };
    }

    function jump(p) {
      if (p.isMemberExpression() && p.get('object').isThisExpression()) {
        inspect(methods.get(member(p.node)));
      } else if (p.isReferencedIdentifier()) {
        const binding = p.scope.getBinding(p.node.name)?.path;
        if (binding?.isFunctionDeclaration()) inspect(binding);
        else if (binding?.isVariableDeclarator()) {
          const init = binding.get('init');
          if (init.isArrowFunctionExpression() || init.isFunctionExpression()) inspect(init);
        }
      }
    }

    function inspect(scope) {
      if (!scope || scopes.has(scope.node)) return;
      scopes.add(scope.node);
      scope.traverse({
        enter(p) {
          if (p.parentPath.isIfStatement() || p.parentPath.isConditionalExpression()) {
            const result = constant(p.parentPath.get('test'));
            if (result.known && (p.key === 'consequent' && !result.value || p.key === 'alternate' && result.value)) {
              p.skip();
              return;
            }
          }
          if (p.key === 'right' && p.parentPath.isLogicalExpression()) {
            const left = constant(p.parentPath.get('left'));
            const operator = p.parent.operator;
            if (left.known && (operator === '&&' && !left.value || operator === '||' && left.value || operator === '??' && left.value != null)) {
              p.skip();
              return;
            }
          }
          const previous = p.inList && p.key > 0 ? p.getPrevSibling() : null;
          if (previous?.isReturnStatement() || previous?.isThrowStatement()) {
            p.skip();
            return;
          }
          if (p.isFunction() && !p.parentPath.isJSXExpressionContainer() &&
            !p.parentPath.isCallExpression() && !p.parentPath.isObjectProperty()) {
            p.skip();
            return;
          }
          module.live.push(p);
          if (p.isJSXOpeningElement()) {
            // JSX staged in an unreferenced local variable never mounts.
            const variable = p.findParent(parent => parent.isVariableDeclarator());
            if (variable?.node.id.type === 'Identifier' && !variable.scope.getBinding(variable.node.id.name)?.referenced) return;
            const target = module.imports.get(name(p.node.name));
            if (target) module.mounted.add(target);
          } else if (p.isJSXAttribute() && ['component', 'as'].includes(name(p.node.name))) {
            const target = module.imports.get(name(p.node.value?.expression));
            if (target) module.mounted.add(target);
          } else if (p.isReferencedIdentifier() || p.isMemberExpression()) {
            jump(p);
          }
        }
      });
    }
    for (const scope of roots) inspect(scope);
    return module;
  }

  function reachable() {
    const found = new Map();
    const queue = [APP];
    for (const file of queue) {
      if (found.has(file)) continue;
      const module = visited(file);
      found.set(file, module);
      queue.push(...module.mounted, ...module.forwards);
    }
    return found;
  }

  return { root, use, source, relative, visited, reachable, resolve, traverse, t };
}

function expressionHas(p, key) {
  function matches(node) {
    return member(node) === key || node.type === 'Identifier' && node.name === key;
  }
  if (matches(p.node)) return true;
  let found = false;
  p.traverse({
    enter(child) {
      if (matches(child.node) && !(child.key === 'key' && child.parentPath.isObjectProperty())) {
        found = true;
        child.stop();
      }
    }
  });
  return found;
}

function activeUse(where, key) {
  return where?.live.some(p => (
    (p.isJSXExpressionContainer() || p.isConditionalExpression() || p.isLogicalExpression() ||
      p.isIfStatement() || p.isCallExpression() || p.isReturnStatement()) &&
    expressionHas(p.isIfStatement() || p.isConditionalExpression() ? p.get('test') : p, key)
  ));
}

function attr(where, key, predicate) {
  return where?.live.some(p => p.isJSXAttribute() && name(p.node.name) === key && predicate(p));
}

function assertMounts(graph, ctx) {
  assert(graph.has(BOARD) && graph.has(BOARD_CONTAINER), 'App 到 Board 的挂载链缺失');
  assert(graph.get(BOARD)?.mounted.has(DRAWER), 'Board 未挂载抽屉');
  assert(graph.get(DRAWER)?.mounted.has(SYNC) && graph.has(SYNC), '抽屉未挂载 SyncButton');
  assert(attr(graph.get(BOARD), 'signedIn', p => expressionHas(p, 'isLoggedIn')), '抽屉未接登录态');
  assert(activeUse(graph.get(DRAWER), 'signedIn'), '同步入口未消费登录态');
  assert(attr(graph.get(SYNC), 'onClick', p => expressionHas(p, 'onSyncClick')) &&
    graph.get(SYNC).live.some(p => p.isReferencedIdentifier({ name: 'onSyncClick' })), '同步按钮未接点击处理器');
  const { traverse, visited } = ctx;
  let connected = false;
  traverse(visited(SYNC).ast, {
    ObjectProperty(p) {
      if (name(p.node.key) !== 'onSyncClick' || !p.get('value').isArrowFunctionExpression()) return;
      const property = p.get('value.body');
      const declaration = p.findParent(node => node.isVariableDeclarator());
      const binding = declaration?.scope.getBinding(name(declaration.node.id));
      connected ||= property.isCallExpression() && name(property.node.callee) === 'getApiObjects' &&
        binding?.referencePaths.some(ref => ref.parentPath.isCallExpression() && name(ref.parent.callee) === 'connect');
    }
  });
  assert(connected, '同步按钮未接手动请求');
}

function assertOffline(graph) {
  assert(attr(graph.get(BOARD_CONTAINER), 'offlineVoiceAlert', p => expressionHas(p, 'offlineVoiceAlert')),
    'Board 容器未传离线语音状态');
  assert(graph.get(BOARD)?.live.some(p => p.isLogicalExpression({ operator: '&&' }) &&
    p.get('right').isJSXElement() && expressionHas(p.get('left'), 'offlineVoiceAlert')), '离线提示未接实际渲染');
}

function assertQuickUnlock(graph) {
  assert(attr(graph.get(BOARD), 'quickUnlock', p => expressionHas(p, 'quickUnlockActive')), '快捷解锁设置未传入抽屉');
  assert(attr(graph.get(BOARD), 'onToggleLock', p => expressionHas(p, 'toggleLock') ||
    expressionHas(p, 'handleToggleLock') || expressionHas(p, 'onToggleLock') || expressionHas(p, 'onLockClick')), '抽屉未接锁定处理器');
  assert(attr(graph.get(BOARD_CONTAINER), 'onLockClick', p => expressionHas(p, 'handleLockClick')), 'Board 容器未接锁定处理器');
  assert(graph.get(DRAWER)?.live.some(p => p.isCallExpression() && name(p.node.callee) === 'onToggleLock') &&
    activeUse(graph.get(DRAWER), 'quickUnlock'), '抽屉开关未驱动锁定处理器');
}

function assertSwitches(graph, ctx) {
  const settings = [...graph].filter(([file]) => file.startsWith('src/components/Settings/'));
  assert(graph.has('src/components/Settings/Settings.component.js'), 'App 的设置页未挂载');
  const mappings = {
    isFixedGrid: 'isFixed', active: 'isScanning', followFont: 'followFont',
    quickUnlockActive: 'quickUnlockActive'
  };
  let count = 0;
  const issues = [];
  for (const [file, module] of settings) {
    for (const p of module.live) {
      if (!p.isJSXOpeningElement() || !/^(Switch|Checkbox)$/.test(name(p.node.name))) continue;
      const attributes = p.get('attributes');
      const checked = attributes.find(a => name(a.node.name) === 'checked');
      const onChange = attributes.find(a => name(a.node.name) === 'onChange');
      if (!checked && !onChange) continue;
      count++;
      let key;
      checked?.traverse({
        MemberExpression(node) { key = member(node.node); node.stop(); },
        ReferencedIdentifier(node) {
          if (!['Boolean', 'undefined'].includes(node.node.name)) {
            key = node.node.name;
            node.stop();
          }
        }
      });
      const consumerKey = mappings[key] || key;
      const consumers = [...graph].filter(([target]) => !target.startsWith('src/components/Settings/'));
      let consumed = consumers.some(([, consumer]) => activeUse(consumer, consumerKey));
      if (key === 'closeFamilyConfirmed') {
        ctx.traverse(module.ast, {
          JSXAttribute(prop) {
            if (name(prop.node.name) === 'disabled' && expressionHas(prop, key)) consumed = true;
          }
        });
      }
      if (key === 'followFont') {
        ctx.traverse(module.ast, {
          IfStatement(test) {
            const handler = test.findParent(parent => parent.isClassMethod() || parent.isClassProperty());
            const handlerName = name(handler?.node.key);
            if (handlerName && expressionHas(test.get('test'), key) &&
              module.live.some(p => p.isMemberExpression() && member(p.node) === handlerName)) consumed = true;
          }
        });
      }
      const handler = onChange?.node.value?.expression;
      const wired = handler && !ctx.t.isNullLiteral(handler) && !ctx.t.isBooleanLiteral(handler) &&
        (!ctx.t.isArrowFunctionExpression(handler) ||
          (ctx.t.isBlockStatement(handler.body) ? handler.body.body.length > 0 : !ctx.t.isLiteral(handler.body)));
      if (key === 'activeImprovePhrase' || !key || !wired || !consumed) {
        issues.push(file + ':' + p.node.loc.start.line + ' ' + (key || '<unknown>'));
      }
    }
  }
  assert(count > 0, '未发现已挂载的受控设置开关');
  assert(!issues.length, '开关缺少变更处理器或挂载消费端：\n' + issues.join('\n'));
}

function checkOverseas(ctx) {
  const hits = [];
  const dependencyHits = ctx.source('package.json').match(OVERSEAS_SDK);
  if (dependencyHits) hits.push('package.json: ' + dependencyHits[0]);
  for (const directory of ['src', 'public']) {
    for (const file of files(path.join(ctx.root, directory))) {
      if (!/\.(?:jsx?|mjs|html?|md|css|json|svg)$/i.test(file)) continue;
      const relative = ctx.relative(file);
      let body = ctx.source(relative);
      if (/\.(?:jsx?|mjs)$/.test(file)) {
        const comments = ctx.visited(relative).ast.comments;
        for (const comment of [...comments].reverse()) {
          body = body.slice(0, comment.start) + comment.value.replace(/[^\n]/g, ' ') + ' '.repeat(comment.end - comment.start - comment.value.length) + body.slice(comment.end);
        }
      } else {
        body = body.replace(/<!--[\s\S]*?-->/g, comment => comment.replace(/[^\n]/g, ' '));
      }
      const lines = body.split(/\r?\n/);
      const matches = [];
      lines.forEach((line, index) => {
        const match = line.match(OVERSEAS) || line.match(LIVE_GTAG) || line.match(OVERSEAS_SDK);
        if (match) matches.push((index + 1) + ':' + match[0]);
      });
      if (matches.length) hits.push(relative + ' (' + matches.length + ') ' + matches.slice(0, 3).join(', '));
    }
  }
  assert(!hits.length, '海外依赖命中 ' + hits.length + ' 个文件：\n' + hits.join('\n'));
}

function checkPublic(ctx, graph) {
  const itemFile = DIALOG + 'CommunicatorDialogBoardItem.component.js';
  assert(graph.has(itemFile), '未覆盖实际图板列表项');
  const targets = [itemFile, DIALOG + 'CommunicatorDialog.component.js', DIALOG + 'CommunicatorDialog.container.js'];
  for (const file of targets) {
    ctx.traverse(ctx.visited(file).ast, {
      JSXOpeningElement(p) {
        assert(!/^PublishBoard(?:Button|Dialog)$/.test(name(p.node.name)), file + ': 新建公开控件');
      },
      CallExpression(p) {
        if (file !== itemFile || !['publishBoard', 'withdrawBoard'].includes(member(p.node.callee) || name(p.node.callee))) return;
        const board = name(p.node.arguments[0]);
        const publicCheck = (test, operator) => ctx.t.isBinaryExpression(test, { operator }) &&
          member(test.left) === 'isPublic' && name(test.left.object) === board &&
          ctx.t.isBooleanLiteral(test.right, { value: true });
        const method = p.getFunctionParent();
        const guard = method?.node.body?.body?.[0];
        const guardTest = guard?.test?.operator === '||' ? guard.test.left : guard?.test;
        const refused = guard?.type === 'IfStatement' && guard.consequent.type === 'ReturnStatement' &&
          publicCheck(guardTest, '!==');
        const guardedClick = p.findParent(parent => parent.isLogicalExpression({ operator: '&&' }) && publicCheck(parent.node.left, '==='));
        assert(refused || (member(p.node.callee) === 'withdrawBoard' && guardedClick),
          file + ':' + p.node.loc.start.line + ' 公开相关回调缺少严格撤回约束');
      },
      ObjectProperty(p) {
        if (name(p.node.key) !== 'isPublic') return;
        const write = p.findParent(parent => parent.isCallExpression() &&
          /^(updateBoard|createBoard|publishBoard)$/.test(member(parent.node.callee) || name(parent.node.callee)));
        if (write) assert(ctx.t.isBooleanLiteral(p.node.value, { value: false }),
          file + ':' + p.node.loc.start.line + ' 持久化公开属性必须固定为 false');
      },
      AssignmentExpression(p) {
        if (member(p.node.left) === 'isPublic') assert(ctx.t.isBooleanLiteral(p.node.right, { value: false }),
          file + ':' + p.node.loc.start.line + ' 写入公开属性必须固定为 false');
      }
    });
  }
}

function checkReceiver(ctx, graph) {
  const module = graph.get(RECEIVER);
  assert(module, '接收端未挂载');
  assert(attr(module, 'className', p => p.node.value?.value === 'CommunicationSupportPanel__results'), '接收端结果区未挂载');
  const candidates = [...files(path.join(ctx.root, 'src/components/Board/CommunicationSupport')),
    path.join(ctx.root, 'src/translations/zh-CN.json')];
  const hits = candidates.filter(file => /\.(?:js|json)$/.test(file) && INTERNAL_COPY.test(ctx.source(ctx.relative(file))));
  assert(!hits.length, '接收端内部字段：' + hits.map(ctx.relative).join(', '));
}

function checkNotice(ctx, graph) {
  const file = NOTICES + 'Notifications.component.js';
  assert(graph.has(file), '全站通知未挂载');
  assert.match(ctx.source(NOTICES + 'noticeSlot.js'), /export\s+const\s+EXIT_MS\s*=\s*280\s*;/);
  assert(attr(graph.get(BOARD), 'transitionDuration', p => expressionHas(p, 'EXIT_MS')), '板面提示未用 280ms 退出');
  assert(attr(graph.get(file), 'transitionDuration', p => expressionHas(p, 'EXIT_MS')), '全站通知未用 280ms 退出');
  assert(graph.get(file).live.some(p => p.isStringLiteral() &&
    /^tyjNoticeOut\s+280ms\b/.test(p.node.value)), '离线就绪轻提示动画未采用 280ms');
  assert(attr(graph.get(BOARD), 'onExited', p => {
    let cleared = false;
    p.traverse({
      ObjectProperty(property) {
        if (name(property.node.key) === 'toastMessage' && property.node.value.value === '') cleared = true;
      }
    });
    return cleared;
  }), '板面提示须在退出后清空');
  assert.match(ctx.source('src/components/Board/Board.css'), /@keyframes\s+tyjNoticeOut\s*\{\s*(?:to|100%)\s*\{[^}]*opacity\s*:\s*0\b/);
}


function runtime(ctx, stubs, logger = console) {
  const vm = require('node:vm');
  const babel = ctx.use('@babel/core');
  const commonjs = ctx.use('@babel/plugin-transform-modules-commonjs');
  const jsx = ctx.use('@babel/plugin-transform-react-jsx');
  const cache = new Map();
  const dynamicImport = ({ types: t }) => ({
    visitor: {
      CallExpression(p) {
        if (p.node.callee.type !== 'Import') return;
        p.replaceWith(t.callExpression(t.memberExpression(t.identifier('Promise'), t.identifier('resolve')),
          [t.callExpression(t.identifier('require'), p.node.arguments)]));
      }
    }
  });
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    const code = babel.transformSync(ctx.source(file), {
      filename: path.join(ctx.root, file), babelrc: false, configFile: false,
      plugins: [dynamicImport, jsx, commonjs]
    }).code;
    const evaluate = vm.runInThisContext('(function(module,exports,require,console){' + code + '\n})', { filename: file });
    evaluate(module, module.exports, spec => {
      if (Object.hasOwn(stubs, spec)) return stubs[spec];
      const target = ctx.resolve(file, spec);
      if (target) return load(target);
      assert(!spec.startsWith('.'), file + ': 未配置依赖 ' + spec);
      return ctx.use(spec);
    }, logger);
    return module.exports;
  }
  return load;
}

async function checkObz(ctx) {
  const downloads = [];
  const notices = [];
  const exportErrors = [];
  const react = ctx.use('react');
  const intl = { formatMessage: ({ id }) => id };
  const load = runtime(ctx, {
    'react': react,
    'react-redux': { connect: () => component => component },
    'react-intl': { injectIntl: component => component, intlShape: {}, defineMessages: messages => messages },
    '../../Notifications/Notifications.actions': {},
    '../../Board/Board.selectors': {},
    './Export.component': () => null,
    '../../../api': {},
    '../../../cordova-util': { isAndroid: () => false, isIOS: () => false, isCordova: () => false },
    'file-saver': { saveAs: (blob, filename) => downloads.push({ blob, filename }) },
    axios: { get() { throw new Error('合成 OBZ 禁止联网'); }, post() { throw new Error('合成 OBZ 禁止联网'); } }
  }, { error: error => exportErrors.push(error.message) });
  const { ExportContainer } = load(EXPORT + 'Export.container.js');
  const ids = ['root', 'second'];
  const boards = ids.map(id => ({ id, name: id, tiles: [{ id: id + '-tile', label: '合成 ' + id }] }));
  const container = new ExportContainer({ boards, intl, showNotification: message => notices.push(message) });
  await container.handleExportClick('openboard', '', 12);
  assert.match(notices.at(-1) || '', /boardDownloaded$/, '整板 OBZ 导出失败，检查 boards/intl 传参及导出错误提示 ' + exportErrors.join(' | '));
  assert.equal(downloads.length, 1, '整板 OBZ 必须恰好下载一次');
  assert.match(downloads[0].filename, /\.obz$/i);
  const zip = await ctx.use('jszip').loadAsync(await downloads[0].blob.arrayBuffer());
  const manifest = JSON.parse(await zip.file('manifest.json').async('string'));
  assert.deepEqual(Object.keys(manifest.paths.boards).sort(), ids.slice().sort(), 'OBZ manifest 未包含全部图板');
  assert.equal(manifest.root, manifest.paths.boards.root, 'OBZ 根板引用无效');
  for (const id of ids) {
    const entry = manifest.paths.boards[id];
    assert.equal(entry, 'boards/' + id + '.obf');
    const obf = JSON.parse(await zip.file(entry).async('string'));
    assert.equal(obf.id, id);
    assert(obf.buttons.some(button => button.id === id + '-tile' && button.label === '合成 ' + id), 'OBZ 图板没有实际图卡');
  }
  await container.handleExportClick('openboard', boards[0], 12);
  assert.equal(downloads.length, 2);
  assert.match(downloads[1].filename, /\.obf$/i);
  assert.equal(JSON.parse(await downloads[1].blob.text()).id, ids[0]);
  const empty = new ExportContainer({ boards: [], intl, showNotification: message => notices.push(message) });
  await empty.handleExportClick('openboard', '', 12);
  assert.match(notices.at(-1) || '', /boardDownloadedError$/, '空库必须提示失败');
  assert.equal(downloads.length, 2, '空库不得下载空 OBZ');
}

function checkSpeechRouting(ctx) {
  const hits = [];
  for (const directory of ['src/components', 'src/providers']) {
    for (const file of files(path.join(ctx.root, directory))) {
      if (!/\.(?:js|jsx)$/.test(file)) continue;
      const relative = ctx.relative(file);
      if (relative === SPEECH + 'SpeechProvider.actions.js' || relative === SPEECH + 'tts.js') continue;
      const body = ctx.source(relative);
      if (!/\b(?:speechSynthesis|tts)\b/.test(body)) continue;
      ctx.traverse(ctx.visited(relative).ast, {
        'CallExpression|OptionalCallExpression'(p) {
          const callee = p.node.callee;
          if (member(callee) === 'speak' &&
            ['speechSynthesis', 'tts'].includes(member(callee.object) || name(callee.object))) {
            hits.push(relative + ':' + p.node.loc.start.line);
          }
        }
      });
    }
  }
  assert(!hits.length, '直接调用播报引擎，绕过 1+1：' + hits.join(', '));
}

function checkSpeech(ctx) {
  const calls = [];
  let cancellations = 0;
  const tts = {
    speak(text, options) {
      calls.push({ text, finish: options.onend, owner: options.playbackOwner });
      return Promise.resolve();
    },
    cancel() { cancellations++; }
  };
  const load = runtime(ctx, {
    './tts': tts,
    '../LanguageProvider/LanguageProvider.actions': {},
    '../../i18n': {},
    './speechInterruption': { interruptSpeechQueues() {} },
    '../../components/Notifications/Notifications.actions': {}
  });
  assert.match(ctx.source(SPEECH + 'SpeechProvider.actions.js'), /export\s+function\s+speak\s*\(/);
  const { speak, cancelSpeech } = load(SPEECH + 'SpeechProvider.actions.js');
  const dispatch = () => {};
  const getState = () => ({ speech: { options: {} } });
  const play = (text, playbackOwner) => speak(text, () => {}, { playbackOwner })(dispatch, getState);

  for (let tap = 0; tap < 20; tap++) play('甲', '表达');
  assert.deepEqual(calls.map(call => call.text), ['甲'], '连点应只有一个活跃播报');
  assert.equal(cancellations, 0, '同句连点不得截断当前播报');
  calls[0].finish();
  calls[0].finish();
  assert.deepEqual(calls.map(call => call.text), ['甲', '甲'], '完成后只重播一次，忽略重复完成');
  calls[1].finish();
  assert.equal(calls.length, 2, '队列不得连播旧触发');

  play('甲', '表达');
  play('甲', '表达');
  play('乙', '接收');
  calls[2].finish();
  assert.deepEqual(calls.slice(2).map(call => call.text), ['甲', '乙'], '跨入口切换须丢弃旧重播');
  assert.equal(cancellations, 1);
  play('乙', '接收');
  cancelSpeech()(dispatch);
  calls[3].finish();
  assert.equal(calls.length, 4, '停止后迟到回调不得重播');
  assert.equal(cancellations, 2);

  play('甲', '表达');
  play('甲', '紧急');
  calls[4].finish();
  assert.equal(calls[5].owner, '紧急', '同文字跨入口须换所有者');
  assert.equal(cancellations, 3);
  play('甲', '紧急');
  calls[5].finish({ error: true, reason: 'synthesis' });
  assert.equal(calls.length, 6, '播报失败不得自动重播');
}

async function checkParityHardening({ root = process.cwd(), group, read = file => fs.readFileSync(file, 'utf8') } = {}) {
  assert(group === undefined || ['parity', 'ui'].includes(group), '未知防假绿检查分组');
  const ctx = createSource(path.resolve(root), read);
  let graph;
  const mounted = () => graph || (graph = ctx.reachable());
  const rules = [
    ['MOUNT_SYNC', () => assertMounts(mounted(), ctx)],
    ['MOUNT_OFFLINE', () => assertOffline(mounted())],
    ['MOUNT_UNLOCK', () => assertQuickUnlock(mounted())],
    ['OBZ_ALL', () => checkObz(ctx)],
    ['SWITCH_CONSUMER', () => assertSwitches(mounted(), ctx)],
    ['OVERSEAS', () => checkOverseas(ctx)],
    ['PUBLIC_BOARD', () => checkPublic(ctx, mounted())],
    ['RECEIVER_COPY', () => checkReceiver(ctx, mounted())],
    ['SPEECH_1_PLUS_1', () => checkSpeech(ctx)],
    ['SPEECH_ROUTE', () => checkSpeechRouting(ctx)],
    ['NOTICE_EXIT_280', () => checkNotice(ctx, mounted())]
  ];
  const checks = [];
  for (const [id, run] of rules) {
    if (group && UI_RULES.has(id) !== (group === "ui")) continue;
    try {
      await run();
      checks.push({ id, status: 'PASS' });
    } catch (error) {
      checks.push({ id, status: 'FAIL', message: error.message });
    }
  }
  return { passed: checks.every(check => check.status === 'PASS'), checks };
}

async function requireHardening(root, group) {
  const result = await checkParityHardening({ root, group });
  const failures = result.checks.filter(check => check.status === 'FAIL');
  assert(result.passed, failures.map(check => check.id + ' ' + check.message).join('\n'));
  return result.checks.length + '/' + result.checks.length + ' 防假绿检查通过';
}

module.exports = { checkParityHardening, requireHardening, INTERNAL_COPY, OVERSEAS };

if (require.main === module) {
  const { values } = parseArgs({ options: { root: { type: 'string' } } });
  checkParityHardening({ root: values.root }).then(result => {
    for (const check of result.checks) {
      console.log(check.status + ' ' + check.id + (check.message ? ' ' + check.message : ''));
    }
    process.exitCode = result.passed ? 0 : 1;
  }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
