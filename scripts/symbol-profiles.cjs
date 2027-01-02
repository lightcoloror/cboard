const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const root = path.resolve(__dirname, '..');
const base = '../src/common/communicationSupport/';
const { createSemanticRecord } = require(base + 'semanticRecord');
const { getPictogramAttribution } = require(base + 'pictogramAttribution');
const { getCboardCommunicationConceptProfile } = require(base + 'cboardConceptProfiles');
const history = require('./symbol-visual-history.json');
const modelReviews = require('./symbol-model-reviews.json');
const finalReviews = require('./symbol-final-reviews.json');
const evidence = require(base + 'reviewedCardEvidence.json');
const backgroundEdits = require('./symbol-background-edits.json');
const vocabulary = require(base + 'mulberryVocabulary.json');
const { mulberrySearchRule } = require(base + 'mulberrySearchRules.cjs');
const direct = require(base + 'directCardEnglish.json');
const updates = require(base + 'reviewedPictureUpdates.json');
const semanticPictograms = require(base + 'semanticPictograms.json');
const emergencyPictograms = require(base + 'emergencyPictograms.json');
const supplementalVectorSymbols = require(base + 'supplementalVectorSymbols.cjs');
const zh = { ...require('../src/translations/zh-CN.json'),
  ...require('../src/translations/zh-CN.aac-review.json') };
const en = require('../src/translations/en-US.json');

// Assets retained after replacement and library covers have no current tile.
const retained = {
  'arasaac/family.png': ['家人', 'family', 'people'],
  'arasaac/kids.png': ['孩子们', 'kids', 'pronouns'],
  'arasaac/whoever.png': ['任何人', 'whoever', 'pronouns'],
  'arasaac/reviewed-common/12252.png': ['帮忙', 'help', 'actions'],
  'arasaac/reviewed-common/37217.png': ['聊天', 'chat', 'actions'],
  'arasaac/reviewed-common/8322.png': ['开心果', 'pistachios', 'food'],
  'mulberry/bees_nest.svg': ['蜂巢', 'bees nest', 'animals'],
  'mulberry/bookcase.svg': ['书架', 'bookcase', 'furniture'],
  'mulberry/pistachios.svg': ['开心果', 'pistachios', 'food'],
  'arasaac/arasaac.svg': ['ARASAAC 标志', 'ARASAAC logo', 'library'],
  'arasaac/i_am_pain.png': ['胸口疼痛', 'chest pain', 'health'],
  'arasaac/toOpen.png': ['打开', 'open', 'actions'],
  'arasaac/toShout.png': ['喊叫', 'shout', 'actions'],
  'arasaac/toWait.png': ['等待', 'wait', 'actions'],
  'arasaac/toWatchTv.png': ['看电视', 'watch TV', 'actions'],
  'arasaac/you.png': ['你', 'you', 'pronouns'],
  'arasaac/takeawayContainer.png': ['瓶罐组合', 'assorted cans and bottles', 'containers'],
  'arasaac/picinterpreter-care/11595.png': ['不要', 'do not want', 'actions'],
  'arasaac/picinterpreter-care/11752.png': ['挤压红团', 'squeezing a red ball', 'actions'],
  'arasaac/picinterpreter-care/2367.png': ['我痛', 'I am in pain', 'health'],
  'arasaac/picinterpreter-care/27363.png': ['我不明白你说的话', 'I do not understand what you say', 'repair'],
  'arasaac/picinterpreter-care/32085.png': ['请叫医生', 'please call a doctor', 'health'],
  'arasaac/picinterpreter-care/32648.png': ['帮忙', 'help', 'actions'],
  'arasaac/picinterpreter-care/35271.png': ['医生和注射器', 'doctor and syringe', 'health'],
  'arasaac/picinterpreter-care/37160.png': ['要', 'want', 'actions'],
  'arasaac/picinterpreter-care/32528.png': ['轮椅', 'wheelchair', 'health'],
  'arasaac/picinterpreter-care/39610.png': ['请叫家人', 'please call my family', 'people'],
  'arasaac/picinterpreter-care/39668.png': ['害怕', 'afraid', 'emotions'],
  'arasaac/picinterpreter-care/38481.png': ['不舒服', 'uncomfortable', 'medical'],
  'arasaac/picinterpreter-care/4676.png': ['说慢一点', 'please speak more slowly', 'repair'],
  'arasaac/picinterpreter-care/6071.png': ['请安静', 'please be quiet', 'actions'],
  'arasaac/picinterpreter-care/6625.png': ['你', 'you', 'pronouns'],
  'cboard/cboardRoot.png': ['图板首页', 'home board', 'library'],
  'cboard/picseepal.png': ['核心图板', 'PicSeePal board', 'library'],
  'mulberry/tuyujia-b1-tonight.png': ['今晚', 'tonight', 'time'],
  'mulberry/tuyujia-b1-tomorrow-night.png': ['明晚', 'tomorrow night', 'time'],
  'mulberry/tuyujia-b1-two-waters.png': ['两杯水', 'two glasses of water', 'quantity'],
  'mulberry/tuyujia-b1-only-two-waters.png': ['只喝两杯水', 'only two glasses of water', 'quantity'],
  'mulberry/tuyujia-b1-more-than-two-waters.png': ['不只两杯水', 'more than two glasses of water', 'quantity'],
  'mulberry/tuyujia-b1-only-a-water.png': ['只想喝杯水', 'just want a glass of water', 'quantity'],
  'tuyujia/decline.svg': ['不要', 'do not want', 'core'],
  'tuyujia/find.svg': ['找', 'to find', 'actions'],
  'tuyujia/fill-up-static.svg': ['装满', 'fill up', 'actions'],
  'tuyujia/drop-item.svg': ['掉了', 'dropped item', 'actions'],
  'tuyujia/clinic/clinic-dont-understand.svg': ['听不懂', 'do not understand', 'repair'],
  'tuyujia/clinic/clinic-turn-over.svg': ['翻身', 'turn over', 'actions'],
  'tuyujia/breathing-difficulty.svg': ['呼吸困难', 'difficulty breathing', 'medical'],
  'tuyujia/gesture-shake-head.svg': ['摇头', 'shake head', 'repair'],
  'tuyujia/say-it-again.svg': ['再说一次', 'say it again', 'repair'],
  'tuyujia/help-me.png': ['帮帮我', 'help me', 'request'],
  'tuyujia/passport-slow.svg': ['请慢一点', 'please slow down', 'repair'],
  'tuyujia/afraid.png': ['害怕', 'afraid', 'emotions'],
  'tuyujia/feel-cold.svg': ['冷', 'cold', 'emotions'],
  'tuyujia/fill-up.svg': ['装满', 'fill up', 'actions'],
  'tuyujia/fill-up.png': ['装满', 'fill up', 'actions'],
  'tuyujia/hold-phone.svg': ['拿手机', 'hold a mobile phone', 'actions']
};

// A model guess applies to the picture, not to every utterance using it.
function matchesDigest(expected, actual, alternate, source) {
  return expected === actual || (alternate !== undefined && expected === alternate) ||
    (source !== undefined && expected === source);
}

// Candidate words are never search approvals or runtime exclusions.
function attachModelReview(asset, review, finalReview, alternateDigest) {
  const { sha256, labels, description, ...evidence } = review;
  const signedUses = finalReview?.uses.filter(use => !use.addedAfterReview);
  const actual = asset.senses.filter((_, i) => !finalReview?.uses[i]?.addedAfterReview)
    .map(s => s.labels);
  const historical = finalReview?.priorUses || [];
  // Retired bindings (full or partial card replacements) keep historical evidence without judging retired slots.
  const trailingStart = Math.max(0, labels.length - historical.length);
  const retiredLabelIndices = new Set(
    historical.map((use, idx) =>
      typeof use.labelIndex === 'number' ? use.labelIndex : trailingStart + idx
    )
  );
  const remainingLabels = labels.filter((_, idx) => !retiredLabelIndices.has(idx));
  const expected =
    actual.length === 0 && historical.length
      ? []
      : remainingLabels.map((label, i) => signedUses?.[i]?.approvedLabels || label);
  if (!matchesDigest(sha256, asset.sha256, alternateDigest, asset.backgroundEdit?.sourceSha256) || !description ||
      labels.length !== historical.length + actual.length ||
      JSON.stringify(expected) !== JSON.stringify(actual)) {
    throw new Error('Stale model review: ' + asset.image);
  }
  asset.modelReview = evidence;
  asset.visualDescription = description;
  for (const [i, sense] of asset.senses.entries()) {
    sense.visualDescription = description;
    sense.review.missing = sense.review.missing.filter(v => v !== 'visualDescription');
    if (finalReview?.uses[i]?.addedAfterReview) continue;
    sense.review.visual = evidence.concern || evidence.judgment === '存疑'
      ? 'uncertain' : asset.multipleLabels || evidence.judgment !== '命中'
        ? 'ambiguous' : 'clear';
  }
}

function attachFinalReview(asset, finalReview, alternateDigest) {
  const { uses, sha256, visualDescription, ...decision } = finalReview;
  if (sha256 && !matchesDigest(sha256, asset.sha256, alternateDigest, asset.backgroundEdit?.sourceSha256)) {
    throw new Error('Stale final review image: ' + asset.image);
  }
  if (uses.length !== asset.senses.length || uses.some((use, i) => {
    const { boardId, tileId, usage } = asset.senses[i];
    return use.boardId !== boardId || use.tileId !== tileId || use.usage !== usage;
  })) {
    throw new Error('Stale final review uses: ' + asset.image);
  }
  asset.finalReview = decision;
  if (visualDescription) asset.visualDescription = visualDescription;
  for (const [i, sense] of asset.senses.entries()) {
    const { id, decision, selection, imageMismatch, visual } = uses[i];
    const description = uses[i].visualDescription || visualDescription;
    if (description) {
      sense.visualDescription = description;
      sense.review.missing = sense.review.missing.filter(v => v !== 'visualDescription');
    }
    sense.finalReview = { id, decision, ...(selection && { selection }) };
    if (visual) sense.review.visual = visual;
    if (imageMismatch) {
      sense.review.imageMismatch = imageMismatch;
      sense.review.visual = 'uncertain';
    }
  }
}

function digest(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function alternateSvgDigest(file, bytes) {
  if (!/\.svg$/i.test(file)) return undefined;
  // Preserve all bytes except the line endings Git can change on checkout.
  const text = bytes.toString('latin1');
  const alternate = text.includes('\r\n')
    ? text.replace(/\r\n/g, '\n')
    : text.replace(/\n/g, '\r\n');
  return alternate !== text ? digest(Buffer.from(alternate, 'latin1')) : undefined;
}

function buildProfiles() {
  const dir = path.join(root, 'public/symbols');
  const profiles = new Map();
  const alternateDigests = new Map();
  for (const file of fs.readdirSync(dir, { recursive: true }).sort()) {
    if (!/\.(svg|webp|gif|png|jpe?g|avif)$/i.test(file)) continue;
    const relative = file.split(path.sep).join('/');
    const image = '/symbols/' + relative;
    const bytes = fs.readFileSync(path.join(dir, file));
    const sha256 = digest(bytes);
    const alternateDigest = alternateSvgDigest(file, bytes);
    const backgroundEdit = backgroundEdits[image];
    if (backgroundEdit && sha256 !== backgroundEdit.sha256) {
      throw new Error('Stale symbol background edit: ' + image);
    }
    if (alternateDigest) alternateDigests.set(image, alternateDigest);
    if (evidence[image] && !matchesDigest(evidence[image].sha256, sha256, alternateDigest, backgroundEdit?.sourceSha256)) {
      throw new Error('Stale visual evidence: ' + image);
    }
    const sample = history[image];
    const asset = { image, sha256, library: relative.split('/')[0], senses: [] };
    if (backgroundEdit) asset.backgroundEdit = backgroundEdit;
    // A historical test evaluates one target, not every sense of the image.
    if (sample && matchesDigest(sample.sha256, sha256, alternateDigest)) {
      const { target, valid, firstMeaningHits, imageSha256 } = sample;
      asset.targetTest = { target, valid, firstMeaningHits, imageSha256, size: 72 };
      asset.visualDescription = sample.visualDescription;
    }
    profiles.set(image, asset);
  }
  function add(tile, boardId, boardCategory) {
    const { image, labelKey, id } = tile;
    const asset = profiles.get(image);
    if (!asset) throw new Error('Missing bundled image: ' + image);
    const hint = getCboardCommunicationConceptProfile(labelKey, image) || {};
    const checked = evidence[image] || {};
    const replacementDescriptions = {
      '/symbols/arasaac/family.png': '数位成人和儿童组成的家庭。',
      '/symbols/cboard/cboardRoot.png': '带三列两行图卡的蓝灰色图板缩略图。',
      '/symbols/cboard/picseepal.png': '带四列两行图卡的薄荷色图板缩略图。',
      '/symbols/tuyujia/call-family.svg': '家庭成员与旁边带呼叫提示线的手机。',
      '/symbols/tuyujia/breathing-difficulty.svg': '旧版静态呼吸困难矢量图（留存对照）。',
      '/symbols/tuyujia/gesture-shake-head.svg': '旧版静态摇头矢量图（留存对照）。',
      '/symbols/tuyujia/passport-slow.svg': '旧版静态请慢一点矢量图（留存对照）。',
      '/symbols/tuyujia/say-it-again.svg': '旧版静态再说一次矢量图（留存对照）。',
      '/symbols/tuyujia/clinic/clinic-turn-over.svg': '旧版静态翻身矢量图（留存对照）。',
      '/symbols/tuyujia/cold.svg': '冰蓝缩肩抱臂人物配颤抖弧线与雪花。',
      '/symbols/tuyujia/hot.svg': '暖橙人物松领扇风带额汗，右上配暖阳。',
      '/symbols/tuyujia/scared.svg': '缩肩护胸、眉心蹙起且带微颤弧线的害怕人物。',
      '/symbols/tuyujia/uncomfortable.svg': '微弓肩垂肩、轻抚胸腹交界处的不适人物。',
      '/symbols/tuyujia/dont-understand.svg': '歪头挑眉摊手人物，右上浮现圆润浅蓝问号气泡。',
      '/symbols/tuyujia/quiet.svg': '正面平和人物，居中竖直食指轻贴在对称闭合嘴唇正中。',
      '/symbols/tuyujia/help-me.webp': '半身人物高举手掌呼喊求助，伴柔和浅橙呼唤圆弧。',
      '/symbols/tuyujia/say-again.webp': '左侧说话人物向右发出声波气泡，外围圆形循环箭头依次亮起。',
      '/symbols/tuyujia/slow-down.webp': '人物双掌朝下轻柔下压放缓，配缓动波纹与乌龟速度示意。',
      '/symbols/tuyujia/turn-over.webp': '卧床人物沿上方弧形箭头从仰卧翻为侧卧再对称乒乓回程。',
      '/symbols/tuyujia/find.webp': '手持放大镜沿搜寻轨迹探查问号目标再对称返回的透明动图。',
      '/symbols/tuyujia/fill-up.webp': '透明水杯从空杯单向注水至满杯并短暂保持的透明动图。',
      '/symbols/tuyujia/cough.webp': '侧脸人物掩口前倾咳嗽并伴柔和气流散开的透明动图。',
      '/symbols/tuyujia/sit-up.webp': '卧床人物沿上方弧形箭头撑床坐起再平稳回躺的透明动图。',
      '/symbols/tuyujia/window-open.webp': '双扇窗由闭合状态单向向外敞开并伴微风飘叶短暂保持的透明动图。',
      '/symbols/tuyujia/window-close.webp': '双扇窗由敞开状态单向合拢上锁并短暂保持的透明动图。',
      '/symbols/tuyujia/drop-item.webp': '物品从桌边滑落沿弧线坠地并短暂静止保持的透明动图。',
      '/symbols/tuyujia/fill-up-static.svg': '旧版静态装满矢量图（留存对照）。',
      '/symbols/tuyujia/find.svg': '旧版静态找矢量图（留存对照）。',
      '/symbols/tuyujia/decline.svg': '旧版静态不要矢量图（留存对照）。',
      '/symbols/tuyujia/drop-item.svg': '旧版静态掉了矢量图（留存对照）。',
      '/symbols/tuyujia/window-open.svg': '旧版静态开窗矢量图（留存对照）。',
      '/symbols/tuyujia/window-close.svg': '旧版静态关窗矢量图（留存对照）。'
    };
    const isIndex = boardId === 'mulberry-index';
    const file = image.split('/').pop();
    const rule = asset.library === 'mulberry' ? vocabulary.entries[file] : null;
    const indexRule = isIndex ? mulberrySearchRule(file) : null;
    const source = image === '/symbols/tuyujia/fill-up.svg'
      ? getPictogramAttribution({ image: '/symbols/tuyujia/fill-up.png' })
      : getPictogramAttribution({ ...tile, id: image.split('/').pop(),
        ...(image.startsWith('/symbols/arasaac/picinterpreter-care/') ? {
          pictogramProvider: 'arasaac', pictogramOriginalId: path.parse(image).name
        } : {}) });
    const category = checked.category || tile.communicationCategory || hint.category ||
      (labelKey?.startsWith('symbol.') ? labelKey.split('.')[1] : '') ||
      (tile.loadBoard ? 'navigation' : boardCategory);
    const synonymList = v => Array.isArray(v) ? v : String(v || '').split(/[,，]/);
    const record = createSemanticRecord({
      visualDescription: asset.visualDescription || replacementDescriptions[image],
      ...checked, source, category,
      zh: checked.zh || tile.label || indexRule?.zh || hint.label || zh[labelKey],
      en: checked.en || tile.english || direct[tile.label] || indexRule?.en || en[labelKey],
      zhSynonyms: (isIndex && indexRule?.synonymsZh) ||
        [...synonymList(tile.communicationSynonyms), ...(hint.synonyms || []),
          ...(indexRule?.synonymsZh || []), ...(updates[id]?.terms || []), ...(checked.zhSynonyms || [])],
      relatedTerms: [...synonymList(tile.communicationRelatedTerms), ...(hint.relatedTerms || []),
        ...(indexRule?.relatedTerms || [])],
      excludeTokens: [...synonymList(tile.communicationExcludeTokens),
        ...((indexRule || rule)?.excludeQueries || []), ...(hint.excludeTokens || []), ...(checked.excludeTokens || [])]
    });
    if (!/[\u3400-\u9fff0-9]/.test(record.labels.zh) || !/[a-z]/i.test(record.labels.en) ||
        !source || !record.category) throw new Error('Missing metadata: ' + image + JSON.stringify(record.labels));
    asset.senses.push({ boardId, tileId: id, labelKey, usage: tile.loadBoard ? 'navigation' :
      isIndex ? 'index' : boardId === 'retained' ? 'retained' :
      boardId === 'supplemental' ? 'supplemental' : 'card',
      ...(tile.vocalization && { vocalization: tile.vocalization }),
      ...(tile.loadBoard && { loadBoardId: tile.loadBoard }), ...record });
  }
  for (const { src, id } of require('../src/api/mulberry-symbols.json')) {
    add({ image: src, labelKey: id, id }, 'mulberry-index');
  }
  for (const [file, [label, english, communicationCategory]] of Object.entries(retained)) {
    add({ image: '/symbols/' + file, id: file, label, english, communicationCategory }, 'retained');
  }
  for (const [id, { zh, en, category, visualDescription, image, retained }] of Object.entries(supplementalVectorSymbols)) {
    const vector = `/symbols/tuyujia/${id}.svg`;
    const asset = profiles.get(vector);
    if (!asset) throw new Error('Missing bundled image: ' + vector);
    asset.visualDescription = visualDescription;
    const tile = { id, label: zh, english: en, communicationCategory: category };
    add({ ...tile, image: vector }, image || retained ? 'retained' : 'supplemental');
  }
  const boards = [...require('../src/api/boards.json').advanced, ...require('../src/api/corePicSeePal.json')];
  for (const board of boards) {
    const category = en[board.nameKey] || board.name;
    for (const tile of board.tiles) if (tile.image) add(tile, board.id, category);
  }
  for (const [id, { zh, en, category, image, terms }] of Object.entries(supplementalVectorSymbols)) {
    if (image) add({ image, id, label: zh, english: en, communicationCategory: category,
      communicationSynonyms: terms }, 'supplemental');
  }
  for (const [kind, { image, zh, en, category }] of Object.entries(semanticPictograms)) {
    const url = image || emergencyPictograms[kind];
    const asset = profiles.get(url);
    if (!asset) throw new Error('Missing semantic pictogram: ' + kind);
    if (!asset.senses.length) {
      asset.visualDescription = semanticPictograms[kind].visualDescription;
      add({ image: url, id: kind, label: zh, english: en, communicationCategory: category }, 'retained');
    }
  }
  for (const asset of profiles.values()) {
    asset.multipleLabels = new Set(asset.senses.map(s => s.labels.zh)).size > 1;
    if (!asset.senses.length) throw new Error('Uncatalogued asset: ' + asset.image);
    const modelReview = modelReviews[asset.image];
    const finalReview = finalReviews[asset.image];
    const alternateDigest = alternateDigests.get(asset.image);
    if (modelReview && !modelReview.supersededBy) attachModelReview(asset, modelReview, finalReview, alternateDigest);
    if (finalReview && !finalReview.supersededBy) attachFinalReview(asset, finalReview, alternateDigest);
  }
  const assets = [...profiles.values()];
  const summary = {
    files: assets.length,
    records: assets.reduce((n, a) => n + a.senses.length, 0),
    multipleLabels: assets.filter(a => a.multipleLabels).length,
    withDescription: assets.filter(a => a.senses.some(s => s.visualDescription)).length,
    withModelReview: assets.filter(a => a.modelReview).length,
    withTest: assets.filter(a => a.targetTest || a.senses.some(s => s.review.blindTest)).length
  };
  return { version: 1, vocabularyVersion: vocabulary.version, summary, assets };
}

function writeProfiles(data, target) {
  fs.writeFileSync(target, JSON.stringify(data, null, 2) + '\n');
}

if (require.main === module) {
  const data = buildProfiles();
  if (process.argv[2]) writeProfiles(data, process.argv[2]);
  console.log(data.assets.length, 'assets,', data.assets.flatMap(a => a.senses).length, 'records');
}
module.exports = { buildProfiles, writeProfiles, attachModelReview };
