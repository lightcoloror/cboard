import supplementalVectorSymbols from './supplementalVectorSymbols.cjs';
import { semanticPictogram, semanticPictograms } from './semanticPictograms.cjs';

const PUBLIC_PICTOGRAM_PROVIDERS = new Set([
  'arasaac',
  'globalsymbols',
  'opensymbols',
  'mulberry',
  'wikimedia-commons',
  'cboard',
  'cboard-default',
  'tuyujia',
  'tuyujia-curated'
]);

export const DEVICE_PRIVATE_PICTOGRAM_PROVIDER = 'device-private';
export const DEFAULT_DEVICE_PRIVATE_PICTOGRAM_LICENSE =
  '设备私有图片（未声明公开许可）';
export const AI_GENERATED_PICTOGRAM_LICENSE =
  'AI 生成内容，仅限当前设备使用；使用受模型服务条款约束';

const TUYUJIA_BUNDLED_VECTOR_IDS = [
  'hold-phone',
  'say-it-again',
  'hand-to-me',
  'feel-cold',
  'want',
  'dont-want',
  'decline',
  'fill-up-static',
  'pain-general',
  'drop-item',
  'call-doctor',
  'happy',
  'find',
  'back-ache',
  'pain-scale-1-none',
  'pain-scale-2-mild',
  'pain-scale-3-moderate',
  'pain-scale-4-severe',
  'pain-scale-5-extreme',
  'pain-scale-unsure',
  'folder-supplement',
  'cold-water',
  'ice-water',
  'cold',
  'hot',
  'scared',
  'uncomfortable',
  'dont-understand',
  'breathing-difficulty',
  'gesture-shake-head',
  'passport-slow',
  ...Object.keys(supplementalVectorSymbols),
  ...Object.keys(semanticPictograms).flatMap(kind => {
    const image = semanticPictogram(kind);
    const id = /^\/symbols\/tuyujia\/([^/]+)\.svg$/.exec(image)?.[1];
    return id ? [id] : [];
  })
];

const TUYUJIA_BUNDLED_ANIMATED_IDS = [
  'breathing-hard',
  'nod-yes',
  'shake-no',
  'drink-water',
  'say-again',
  'help-me',
  'turn-over',
  'pat-back',
  'slow-down',
  'find',
  'fill-up',
  'cough',
  'sit-up',
  'window-open',
  'window-close',
  'drop-item'
];

const TUYUJIA_CLINIC_VECTOR_IDS = [
  'clinic-pause',
  'clinic-dont-understand',
  'clinic-explain',
  'clinic-turn-over',
  'clinic-suction',
  'clinic-register',
  'clinic-blood-draw',
  'clinic-iv-drip'
];

function normalizeString(value) {
  return String(value || '').trim();
}

function normalizeOptionalString(value) {
  const normalized = normalizeString(value);
  return normalized || null;
}

function normalizeHttpsUrl(value) {
  const normalized = normalizeOptionalString(value);
  return normalized && /^https:\/\//i.test(normalized) ? normalized : null;
}

function getOriginalId(value, fallback = '') {
  const direct = normalizeString(value);
  if (direct) return direct;

  const segments = normalizeString(fallback).split('/');
  return segments[segments.length - 1] || '';
}

export function normalizePictogramAttribution(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const provider = normalizeString(value.provider).toLocaleLowerCase();
  const originalId = normalizeString(value.originalId);
  const name = normalizeString(value.name);
  const license = normalizeString(value.license);
  const sourceUrl = normalizeString(value.sourceUrl);
  const isDevicePrivate = provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER;
  const hasSafeSourceUrl = isDevicePrivate
    ? sourceUrl.startsWith('device-private://')
    : Boolean(normalizeHttpsUrl(sourceUrl)) ||
      (provider === 'tuyujia' &&
        ((originalId === 'fill-up' || TUYUJIA_BUNDLED_VECTOR_IDS.includes(originalId)) &&
          sourceUrl === `/symbols/tuyujia/${originalId}.svg` ||
          TUYUJIA_BUNDLED_ANIMATED_IDS.includes(originalId) &&
          sourceUrl === `/symbols/tuyujia/${originalId}.webp` ||
          TUYUJIA_CLINIC_VECTOR_IDS.includes(originalId) &&
          sourceUrl === `/symbols/tuyujia/clinic/${originalId}.svg`));

  if (
    !provider ||
    !originalId ||
    !name ||
    !license ||
    !hasSafeSourceUrl ||
    (!isDevicePrivate && !PUBLIC_PICTOGRAM_PROVIDERS.has(provider))
  ) {
    return null;
  }

  return {
    provider,
    originalId,
    name,
    license,
    licenseUrl: normalizeHttpsUrl(value.licenseUrl),
    author: normalizeOptionalString(value.author),
    authorUrl: normalizeHttpsUrl(value.authorUrl),
    sourceUrl,
    repoKey: normalizeOptionalString(value.repoKey),
    ...(normalizeOptionalString(value.copyrightHolder) && {
      copyrightHolder: normalizeOptionalString(value.copyrightHolder)
    }),
    ...(normalizeOptionalString(value.modifications) && {
      modifications: normalizeOptionalString(value.modifications)
    })
  };
}

export function normalizePublicPictogramAttribution(value) {
  const attribution = normalizePictogramAttribution(value);
  return attribution &&
    attribution.provider !== DEVICE_PRIVATE_PICTOGRAM_PROVIDER
    ? attribution
    : null;
}

export function createDevicePrivatePictogramAttribution(value = {}) {
  const boardId = normalizeString(value.boardId);
  const tileId = normalizeString(value.tileId);
  const originalId =
    normalizeString(value.originalId) ||
    [boardId, tileId].filter(Boolean).join(':') ||
    'personal-image';
  const sourceSegments = [
    'personal-image',
    boardId || 'unscoped',
    tileId || originalId
  ].map(segment => encodeURIComponent(segment));

  return normalizePictogramAttribution({
    provider: DEVICE_PRIVATE_PICTOGRAM_PROVIDER,
    originalId,
    name:
      normalizeString(value.name) ||
      normalizeString(value.label) ||
      '个人熟悉图片',
    license:
      normalizeString(value.license) ||
      DEFAULT_DEVICE_PRIVATE_PICTOGRAM_LICENSE,
    licenseUrl: null,
    author: normalizeOptionalString(value.author),
    authorUrl: null,
    sourceUrl: `device-private://${sourceSegments.join('/')}`,
    repoKey: null
  });
}

export function createAiGeneratedPictogramAttribution(value = {}) {
  const generationId = normalizeString(value.generationId);
  const recordId = normalizeString(value.recordId);
  const originalId = generationId || recordId;
  const provider = normalizeString(value.provider);
  const model = normalizeString(value.model);

  if (!originalId) return null;

  return normalizePictogramAttribution({
    provider: DEVICE_PRIVATE_PICTOGRAM_PROVIDER,
    originalId,
    name: provider ? `AI 生成图符 / ${provider}` : 'AI 生成图符',
    license: AI_GENERATED_PICTOGRAM_LICENSE,
    licenseUrl: null,
    author: model ? `模型：${model}` : null,
    authorUrl: null,
    sourceUrl: `device-private://ai-generated/${encodeURIComponent(
      originalId
    )}`,
    repoKey: [provider, model].filter(Boolean).join('/') || null
  });
}

function buildBundledAttribution(value) {
  const image = normalizeString(value && value.image);
  const originalId = getOriginalId(value && value.id, image);
  const lowerImage = image.toLocaleLowerCase();

  if (!originalId || !image) return null;

  // These shipped project assets are distinct from device-private AI cards.
  const vectorId = TUYUJIA_BUNDLED_VECTOR_IDS.find(id => lowerImage === `/symbols/tuyujia/${id}.svg`);
  if (vectorId) {
    return normalizePictogramAttribution({
      provider: 'tuyujia', originalId: vectorId, name: '图语家 · 矢量图卡',
      sourceUrl: `/symbols/tuyujia/${vectorId}.svg`,
      author: '图语家', license: '未单独声明开放许可', repoKey: 'tuyujia'
    });
  }
  const animatedId = TUYUJIA_BUNDLED_ANIMATED_IDS.find(id => lowerImage === `/symbols/tuyujia/${id}.webp`);
  if (animatedId) {
    return normalizePictogramAttribution({
      provider: 'tuyujia', originalId: animatedId, name: '图语家 · 动态图卡',
      sourceUrl: `/symbols/tuyujia/${animatedId}.webp`,
      author: '图语家', license: '未单独声明开放许可', repoKey: 'tuyujia'
    });
  }
  const clinicVectorId = TUYUJIA_CLINIC_VECTOR_IDS.find(
    id => lowerImage === `/symbols/tuyujia/clinic/${id}.svg`
  );
  if (clinicVectorId) {
    return normalizePictogramAttribution({
      provider: 'tuyujia',
      originalId: clinicVectorId,
      name: '图语家 · 矢量图卡',
      sourceUrl: `/symbols/tuyujia/clinic/${clinicVectorId}.svg`,
      author: '图语家',
      license: '未单独声明开放许可',
      repoKey: 'tuyujia'
    });
  }
  if (lowerImage === '/symbols/tuyujia/takeaway-box-commons-70059284.png') {
    return normalizePictogramAttribution({
      provider: 'wikimedia-commons',
      originalId: '70059284',
      name: 'Wikimedia Commons',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      author: 'SIUkcjdkhvi',
      authorUrl: 'https://commons.wikimedia.org/wiki/User:SIUkcjdkhvi',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:HK_white_lunch_box_empty_container_LGM_H28PL_June_2018_01.jpg',
      repoKey: 'wikimedia-commons',
      modifications: '离线移除背景，导出透明 PNG'
    });
  }

  const bundled = /^\/symbols\/tuyujia\/(help-me|afraid|hungry|shout|you|open-box|fill-up)\.png$/.exec(lowerImage);
  if (bundled && bundled[1] === 'fill-up') {
    return normalizePictogramAttribution({
      provider: 'tuyujia', originalId: bundled[1], name: '图语家 · 矢量图卡',
      sourceUrl: '/symbols/tuyujia/fill-up.svg',
      author: '图语家', license: '未单独声明开放许可', repoKey: 'tuyujia'
    });
  }
  if (bundled) {
    return normalizePictogramAttribution({
      provider: 'tuyujia', originalId: bundled[1], name: '图语家 · AI 生成图卡',
      author: '图语家 / OpenAI ImageGen', license: 'AI 生成，未单独声明开放许可',
      sourceUrl: 'https://openai.com/',
      repoKey: 'tuyujia'
    });
  }

  if (['/symbols/picom/59359.png', '/symbols/picom/58853.png'].includes(lowerImage)) {
    const wash = lowerImage.endsWith('/59359.png');
    return normalizePictogramAttribution({
      provider: 'globalsymbols',
      originalId: wash ? '59359' : '58853',
      name: 'PiCom AI Realistic Symbols / Global Symbols',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      author: 'Sensory App House with Global Symbols',
      sourceUrl: wash
        ? 'https://globalsymbols.com/uploads/production/image/imagefile/59358/129_59359_eb7b2097-b0a1-442f-b809-0c21b58814e3.png'
        : 'https://globalsymbols.com/uploads/production/image/imagefile/58852/129_58853_99ca948b-8e54-498d-89f8-2e950deaf04c.png',
      repoKey: 'ai-realistic-symbols-a-picom-collection'
    });
  }

  if (lowerImage === '/symbols/picom/63000.png') {
    return normalizePictogramAttribution({
      provider: 'globalsymbols',
      originalId: '63000',
      name: 'PiCom AI Cartoon Symbols / Global Symbols',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      author: 'Sensory App House with Global Symbols',
      sourceUrl: 'https://globalsymbols.com/uploads/production/image/imagefile/62998/193_63000_c0e2565d-f9f3-4306-926d-643fc8eee421.png',
      repoKey: 'ai-cartoon-symbols-picom-core-fringe-set'
    });
  }

  if (lowerImage === '/symbols/jellow/6308.png') {
    return normalizePictogramAttribution({
      provider: 'globalsymbols',
      originalId: '6308',
      name: 'Jellow / Global Symbols',
      license: 'CC BY-NC-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
      author: 'IDC School of Design',
      sourceUrl: 'https://globalsymbols.com/uploads/production/image/imagefile/6308/14_6308_beed403e-4c4d-4dea-a13d-015200d7f9d3.svg',
      repoKey: 'jellow'
    });
  }

  if (lowerImage.includes('/symbols/mulberry/')) {
    return normalizePictogramAttribution({
      provider: 'mulberry',
      originalId,
      name: 'Mulberry Symbols',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      author: 'Mulberry Symbols',
      authorUrl: 'https://mulberrysymbols.org/',
      sourceUrl: 'https://mulberrysymbols.org/',
      repoKey: 'mulberry'
    });
  }

  // OpenSymbols' legacy ARASAAC edition carries a different licence.
  if (lowerImage === '/symbols/arasaac/opensymbols/wait-12085.png') {
    return normalizePictogramAttribution({
      provider: 'opensymbols',
      originalId: '12085',
      name: 'ARASAAC / OpenSymbols',
      license: 'CC BY-NC-SA 3.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/3.0/',
      author: 'Sergio Palao',
      sourceUrl: 'https://d18vdu4p71yql0.cloudfront.net/libraries/arasaac/wait_3.png',
      repoKey: 'arasaac'
    });
  }

  if (lowerImage.includes('/symbols/arasaac/')) {
    return normalizePictogramAttribution({
      provider: 'arasaac',
      originalId,
      name: 'ARASAAC',
      license: 'CC BY-NC-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
      author: 'Sergio Palao',
      authorUrl: 'https://arasaac.org/',
      sourceUrl: 'https://arasaac.org/',
      repoKey: 'arasaac'
    });
  }

  if (lowerImage.includes('/symbols/cboard/')) {
    return normalizePictogramAttribution({
      provider: 'cboard',
      originalId,
      name: 'CBoard Symbols',
      license: 'CBoard 项目许可声明（未提供逐图独立许可）',
      licenseUrl: 'https://github.com/cboard-org/cboard#license',
      author: 'CBoard',
      authorUrl: 'https://github.com/cboard-org/cboard',
      sourceUrl:
        'https://github.com/cboard-org/cboard/tree/master/public/symbols/cboard',
      repoKey: 'cboard'
    });
  }

  if (lowerImage.includes('/assets/cboard-default/')) {
    return normalizePictogramAttribution({
      provider: 'cboard-default',
      originalId,
      name: 'CBoard 默认图符包',
      license: '按原图符许可：Mulberry CC BY-SA 4.0 / ARASAAC CC BY-NC-SA 4.0',
      licenseUrl: 'https://github.com/cboard-org/cboard#license',
      author: 'CBoard / Mulberry / ARASAAC',
      authorUrl: 'https://github.com/cboard-org/cboard',
      sourceUrl:
        'https://github.com/cboard-org/cboard/blob/master/src/api/boards.json',
      repoKey: 'cboard-default'
    });
  }

  return null;
}

function buildDeclaredPublicAttribution(value) {
  // The bundled OpenSymbols edition has its own source and licence.
  if (normalizeString(value && value.image).toLocaleLowerCase() === '/symbols/arasaac/opensymbols/wait-12085.png') {
    return buildBundledAttribution(value);
  }
  const provider = normalizeString(
    value && value.pictogramProvider
  ).toLocaleLowerCase();
  const originalId = normalizeString(value && value.pictogramOriginalId);

  // Bundled sources sometimes use filenames rather than remote numeric IDs.
  // Retain that identity when platform packaging replaces the image URL.
  if (
    ['arasaac', 'mulberry'].includes(provider) &&
    /^[a-zA-Z0-9_,.-]+\.(png|svg)$/.test(originalId)
  ) {
    return buildBundledAttribution({
      id: originalId,
      image: `/symbols/${provider}/${originalId}`
    });
  }

  const declaredImage = normalizeString(value && value.image).toLocaleLowerCase();
  if (
    provider === 'tuyujia' &&
    TUYUJIA_BUNDLED_ANIMATED_IDS.includes(originalId) &&
    (!declaredImage || declaredImage.endsWith('.webp'))
  ) {
    return buildBundledAttribution({
      id: originalId,
      image: `/symbols/tuyujia/${originalId}.webp`
    });
  }

  if (
    provider === 'tuyujia' &&
    TUYUJIA_BUNDLED_VECTOR_IDS.includes(originalId)
  ) {
    return buildBundledAttribution({
      id: originalId,
      image: `/symbols/tuyujia/${originalId}.svg`
    });
  }

  if (provider !== 'arasaac' || !/^\d+$/.test(originalId)) {
    return null;
  }

  return normalizePictogramAttribution({
    provider: 'arasaac',
    originalId,
    name: 'ARASAAC',
    license: 'CC BY-NC-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
    author: 'Sergio Palao',
    authorUrl: 'https://arasaac.org/',
    sourceUrl: `https://arasaac.org/pictograms/zh/${originalId}`,
    ...(['27363', '36306'].includes(originalId) && { copyrightHolder: 'Gobierno de Aragón' }),
    repoKey: 'arasaac'
  });
}

export function getPictogramAttribution(value) {
  if (!value || typeof value !== 'object') return null;

  const directCandidates = [
    value.pictogramAttribution,
    value.attribution,
    value.source
  ];
  for (let index = 0; index < directCandidates.length; index += 1) {
    const normalized = normalizePictogramAttribution(directCandidates[index]);
    if (normalized) return normalized;
  }

  const declared = buildDeclaredPublicAttribution(value);
  if (declared) return declared;

  const bundled = buildBundledAttribution(value);
  if (bundled) return bundled;

  return value.tile && typeof value.tile === 'object'
    ? getPictogramAttribution(value.tile)
    : null;
}

export function formatPictogramAttribution(value) {
  const attribution = normalizePictogramAttribution(value);
  if (!attribution) return '';

  return [
    attribution.name,
    attribution.author ? `作者：${attribution.author}` : '',
    attribution.copyrightHolder,
    attribution.license,
    attribution.modifications
  ]
    .filter(Boolean)
    .join(' · ');
}
