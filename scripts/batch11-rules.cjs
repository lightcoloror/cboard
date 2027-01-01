const fs = require('node:fs');
const path = require('node:path');

const board = 'src/components/Board/';
const support = board + 'CommunicationSupport/';
const mui = '@material-ui/core';

function checkBatch11(root) {
  const ts = require(require.resolve('typescript', { paths: [root] }));
  const sources = new Map();
  const failures = [];
  const passed = [];

  function read(file) {
    return fs.readFileSync(path.join(root, file), 'utf8');
  }

  function source(file) {
    if (!sources.has(file)) {
      const tree = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
      if (tree.parseDiagnostics.length) throw new Error('无法解析 JSX');
      sources.set(file, tree);
    }
    return sources.get(file);
  }

  function nodes(rootNode, predicate) {
    const result = [];
    function visit(node) {
      if (predicate(node)) result.push(node);
      ts.forEachChild(node, visit);
    }
    visit(rootNode);
    return result;
  }

  function tags(tree, name) {
    return nodes(tree, node =>
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      (!name || node.tagName.getText() === name)
    );
  }

  function prop(tag, name) {
    const attribute = tag.attributes.properties.find(node =>
      ts.isJsxAttribute(node) && node.name.getText() === name
    );
    return attribute && (attribute.initializer || attribute);
  }

  function expression(tag, name) {
    const value = prop(tag, name);
    return value && ts.isJsxExpression(value) ? value.expression : undefined;
  }

  function requireCondition(condition, message) {
    if (!condition) throw new Error(message);
  }

  function run(id, file, check) {
    try {
      check(file);
      passed.push(id);
    } catch (error) {
      failures.push(id + ' ' + file + ' · ' + error.message);
    }
  }

  function controlled(tag) {
    const open = expression(tag, 'open');
    requireCondition(open && ![ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword].includes(open.kind),
      'open 必须由状态表达式控制');
    requireCondition(expression(tag, 'onClose'), '缺少 onClose');
    requireCondition(!prop(tag, 'disableRestoreFocus'), '保留 MUI 默认复焦');
  }

  function stableMount(tag) {
    // Batch 11 uses stable mounting. A later lazy mount must be tracked independently of open.
    for (let parent = tag.parent; parent && !ts.isFunctionLike(parent); parent = parent.parent) {
      requireCondition(!ts.isConditionalExpression(parent) &&
        !(ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken),
      '关闭路径存在条件卸载');
    }
  }

  function importsMui(tree, name) {
    return nodes(tree, ts.isImportDeclaration).some(node => {
      const from = node.moduleSpecifier.text;
      const clause = node.importClause;
      if (from === mui + '/' + name) return clause?.name?.text === name;
      return from === mui && clause?.namedBindings && ts.isNamedImports(clause.namedBindings) &&
        clause.namedBindings.elements.some(item =>
          (item.propertyName || item.name).text === name && item.name.text === name);
    });
  }

  const boardFile = board + 'Board.component.js';
  const sosFile = support + 'EmergencyCommunicationDialog.component.js';
  const receiverFile = support + 'ReceiverLoopPanel.component.js';

  for (const [id, name] of [
    ['B11-01', 'CommunicatorDialog'],
    ['B11-02', 'PrintBoardButton'],
    ['B11-03', 'EmergencyCommunicationDialog']
  ]) {
    run(id, boardFile, file => {
      const entries = tags(source(file), name).filter(tag => name !== 'PrintBoardButton' || prop(tag, 'hideTrigger') ||
        tag.attributes.properties.some(attr => ts.isJsxAttribute(attr) && attr.name.getText() === 'hideTrigger'));
      requireCondition(entries.length === 1, '无法唯一定位 ' + name);
      controlled(entries[0]);
      stableMount(entries[0]);
      const innerFiles = {
        CommunicatorDialog: 'src/components/Communicator/CommunicatorDialog/CommunicatorDialog.component.js',
        PrintBoardButton: 'src/components/UI/PrintBoardButton/PrintBoardDialog.component.js',
        EmergencyCommunicationDialog: sosFile
      };
      const inner = tags(source(innerFiles[name])).find(tag =>
        ['Dialog', 'FullScreenDialog', 'BoardMotionDialog'].includes(tag.tagName.getText()) &&
        expression(tag, 'open')?.getText() === 'open');
      requireCondition(inner, '内层 MUI 弹窗必须接收 open');
      controlled(inner);
      stableMount(inner);
    });
  }

  run('B11-04', support + 'CommunicationManagementDialog.component.js', file => {
    const review = tags(source(file), 'Dialog').find(tag =>
      prop(tag, 'aria-labelledby')?.text === 'communication-confirmed-history-title');
    requireCondition(review, '缺少历史图片回看 Dialog');
    controlled(review);
    stableMount(review);
    const transitions = expression(review, 'TransitionProps');
    requireCondition(transitions && ts.isObjectLiteralExpression(transitions) &&
      transitions.properties.some(item => item.name?.getText() === 'onExited'),
    'TransitionProps.onExited 必须负责退出后的记录清理');
  });

  run('B11-05', board + 'BoardMotionDialog.js', file => {
    const tree = source(file);
    requireCondition(importsMui(tree, 'Fade'), '缺少 MUI Fade 导入');
    const dialog = tags(tree, 'Dialog').find(tag => prop(tag, 'TransitionComponent'));
    requireCondition(expression(dialog || { attributes: { properties: [] } }, 'TransitionComponent')?.getText() ===
      'TransitionComponent', 'BoardMotionDialog 必须使用默认 Fade 的 TransitionComponent 参数');
    requireCondition(nodes(tree, ts.isBindingElement).some(node =>
      node.name.getText() === 'TransitionComponent' && node.initializer?.getText() === 'Fade'),
    '普通弹窗默认过渡必须为 Fade');
  });

  run('B11-06', boardFile, file => {
    const tree = source(file);
    const snackbar = tags(tree, 'Snackbar').find(tag => expression(tag, 'autoHideDuration'));
    requireCondition(importsMui(tree, 'Snackbar') && snackbar, '主板提示须用 MUI Snackbar 计时');
    controlled(snackbar);
    stableMount(snackbar);
    requireCondition(expression(snackbar, 'key') && expression(snackbar, 'message'),
      '提示须有消息及独立计时 key');
    requireCondition(!nodes(tree, ts.isIdentifier).some(node => node.text === 'toastLeaving'),
      '移除旧提示退场状态');
  });

  run('B11-07', board + 'Board.css', file => {
    const css = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
    requireCondition(!/\.Board--simpleBar\s+(?:\.Tile--folder\s+)?\.TileShape(?:--folder)?::before\s*\{/.test(css),
      '移除简化栏面板外形覆盖');
    requireCondition(/\.Board--simpleBar[^{}]*:focus-visible[^{}]*\.TileShape::before\s*\{/.test(css),
      '保留简化栏卡片焦点可见样式');
  });

  run('B11-08', 'public/index.html', file => {
    const html = read(file).replace(/<!--[\s\S]*?-->/g, '');
    const attribute = (tag, name) =>
      new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i')
        .exec(tag)?.slice(1).find(value => value !== undefined);
    const viewport = (html.match(/<meta\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi) || [])
      .filter(tag => attribute(tag, 'name')?.toLowerCase() === 'viewport');
    requireCondition(viewport.length === 1, '需要唯一 viewport');
    const content = attribute(viewport[0], 'content');
    requireCondition(content, 'viewport 缺少 content');
    for (const directive of content.toLowerCase().split(/[,;]/)) {
      const [key, value] = directive.trim().split(/\s*=\s*/);
      if (key === 'user-scalable') requireCondition(['yes', '1'].includes(value), 'viewport 禁锁缩放');
      if (key === 'maximum-scale') requireCondition(Number(value) >= 2, 'maximum-scale 须允许至少 200%');
      if (key === 'minimum-scale') requireCondition(value && Number(value) <= 1, 'minimum-scale 须允许正常初始比例');
    }
  });

  run('B11-09', receiverFile, file => {
    const tree = source(file);
    const starts = nodes(tree, ts.isCallExpression).filter(call =>
      call.expression.getText() === 'speechState.startListening');
    requireCondition(starts.length > 0, '找不到接收识别正常入口');
    for (const call of starts) {
      let handler = call.parent;
      while (handler && !ts.isFunctionLike(handler)) handler = handler.parent;
      const mutations = ['setInputText', 'handleInputTextChange', 'setReviewItems', 'setDialectSourceText',
        'setAsrSuggestions', 'setCorrectionOriginText', 'setReceivePhase', 'setOcrSourceText'];
      requireCondition(handler && typeof handler.pos === 'number' &&
        !nodes(handler, ts.isCallExpression).some(item =>
          item.getStart() < call.getStart() && mutations.includes(item.expression.getText())),
      '开始识别前不得改写已提交文字、配图或来源状态');
      const final = call.arguments[0];
      requireCondition(final && ts.isArrowFunction(final) &&
        nodes(final, ts.isCallExpression).some(item =>
          ['handleInputTextChange', 'applyDialectDraft'].includes(item.expression.getText())),
      '最终结果回调缺少提交入口');
    }
  });

  run('B11-10', receiverFile, file => {
    const warmups = nodes(source(file), ts.isCallExpression).filter(call =>
      call.expression.getText() === 'prepareSelectedPackagedImages' &&
      call.arguments[0]?.getText() === 'result.reviewItems');
    requireCondition(warmups.length === 1, '缺少匹配结果的后台预热入口');
    const [warmup] = warmups;
    let owner = warmup.parent;
    while (owner && !ts.isFunctionLike(owner)) owner = owner.parent;
    const awaited = owner && nodes(owner, ts.isAwaitExpression)
      .some(node => node.pos <= warmup.pos && node.end >= warmup.end);
    const publish = owner && nodes(owner, ts.isCallExpression).some(call =>
      call.expression.getText() === 'setReceivePhase' && call.arguments[0]?.text === 'review' &&
      call.getStart() < warmup.getStart());
    requireCondition(publish && !awaited && warmup.arguments[1]?.getText().includes('isCurrent'),
      '先发布 review，再以 isCurrent 保护后台预热');
  });

  run('B11-11', sosFile, file => {
    const all = tags(source(file));
    const regions = all.filter(tag => {
      const live = prop(tag, 'aria-live');
      const role = prop(tag, 'role');
      return (live && live.text !== 'off') || (role && ['status', 'alert', 'log'].includes(role.text));
    });
    requireCondition(regions.length === 1, 'SOS 仅保留一个状态公告区');
    const region = regions[0];
    const display = all.find(tag =>
      prop(tag, 'className')?.text === 'CommunicationSupportPanel__emergencyDisplay');
    requireCondition(display && display.parent.getText().includes('selected?.text'),
      '保留选中短句的可访问大字');
    requireCondition(!/\b(?:selected|phrase)\b/.test(region.parent.getText()) &&
      !regions.includes(display) && !region.parent.getText().includes('aria-live="assertive"'),
    '播放的短句不得流入主动公告');
  });

  run('B11-12', board + 'BoardMenuDrawer.js', file => {
    const tree = source(file);
    const finder = tags(tree, 'CueGuidedFinderDialog')[0];
    const drawer = tags(tree, 'BoardMotionDialog').find(tag => prop(tag, 'aria-label')?.text === '更多功能与设置');
    const button = tags(tree, 'button').find(tag => prop(tag, 'data-testid')?.text === 'drawer-picture-finder-btn');
    requireCondition(finder && drawer && button, '缺少找图、返回抽屉或触发按钮');
    stableMount(finder);
    const completion = expression(drawer, 'TransitionProps');
    requireCondition(expression(button, 'ref')?.getText() === 'finderButton' &&
      completion && ts.isObjectLiteralExpression(completion) && completion.properties.some(
        item => item.name?.getText() === 'onEntered' &&
          item.initializer?.getText() === 'restoreFinderButtonFocus'
      ), '抽屉进入完成后须尝试复焦找图按钮');
    const restore = nodes(tree, ts.isFunctionDeclaration)
      .find(fn => fn.name?.text === 'restoreFinderButtonFocus');
    requireCondition(expression(finder, 'onReturn')?.getText() === 'closeTool' &&
      restore && /finderButton\.current\??\.focus\(/.test(restore.getText()) &&
      expression(finder, 'onExited'), '缺少找图退出与抽屉复焦交接');
    const finderTree = source(support + 'CueGuidedFinderDialog.component.js');
    requireCondition(tags(finderTree).some(tag =>
      expression(tag, 'TransitionProps')?.getText().match(/\bonExited\b/)),
    '找图需透传 onExited 给弹窗过渡');
  });

  return { passed, failures };
}

function assertBatch11(root) {
  const result = checkBatch11(root);
  if (result.failures.length) throw new Error('第 11 棒静态门禁\n' + result.failures.join('\n'));
  return result.passed.length + '/12 第 11 棒静态规则通过';
}

module.exports = { assertBatch11, checkBatch11 };
