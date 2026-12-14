/* global globalThis, URL */
import { findLocalImageResponse } from './browserImageVerification';
import { isPrivatePerson } from './personalPeople';

const PUBLIC_PROXY_IMAGE = /^\/pictograms\/(?:arasaac\/[0-9]+|curated\/[a-z0-9_-]{1,64}|(?:opensymbols|globalsymbols)\/[a-zA-Z0-9_-]+\.[a-f0-9]{32})\/image$/;
const PACKAGED_IMAGE = /^\/symbols\/(?:cboard|arasaac|mulberry|tuyujia|curated-v1)\/(?:[a-zA-Z0-9_,.-]+\/)*[a-zA-Z0-9_,.-]+\.(?:svg|png|jpe?g|gif|webp)$/i;
const PUBLIC_IMAGE_TYPE = /^image\/(?:svg\+xml|png|jpeg|gif|webp)$/i;
const HASH = /^[a-f0-9]{64}$/;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_CANDIDATES = 4;
const PACKAGED_IMAGE_TIMEOUT_MS = 2500;
// The API picture proxy allows 8 s upstream. Leave time for the response
// body and hash without extending the packaged asset deadline.
const PROXY_IMAGE_TIMEOUT_MS = 9000;
const PACKAGED_REVIEW_TIMEOUT_MS = 6500;
// The review API independently loads and verifies a public proxy asset.
const PROXY_REVIEW_TIMEOUT_MS = 12000;
const VERDICTS = new Set(['match', 'conflict', 'uncertain']);

const INTENTS = {
  openWindow: [
    '把窗户打开',
    [
      '看得见手、动作线或箭头表示开启；仅画窗户或已经敞开的窗户不足以表达这个动作'
    ]
  ],
  callPerson: [
    '叫另一个人过来',
    ['他人在画面中应是明确对象；一般喊叫、疼痛叫喊或电话都不足以表达这个意思']
  ],
  candy: [
    '一颗糖果',
    [
      '能直接辨认一颗糖果，例如糖块或两端拧紧糖纸的包装。单独的容器与倒入液体的动作不足。'
    ]
  ],
  glassesCase: ['眼镜盒', ['要看得到用于装眼镜的盒子；单独一副眼镜不是眼镜盒']],
  glasses: ['眼镜', ['重点是眼镜本身，不是装眼镜的盒子']],
  toilet: ['要上厕所', ['要看到如厕、去厕所或马桶，只有卷纸不能表达上厕所']],
  toiletPaper: [
    '需要卫生纸',
    ['要能辨认卫生纸或卷纸，单独马桶或去厕所动作不足']
  ],
  urgentToilet: [
    '现在要上厕所',
    ['需要把如厕需求和紧迫动作一起画出；静坐等待或只有钟表都不足']
  ],
  waitForToilet: [
    '可以等一下再上厕所',
    ['要看到如厕目标和正在等待的提示；着急奔向厕所相反']
  ],
  cannotFind: [
    '没找到要找的东西',
    ['图像应表达寻找以及没有找到，例如放大镜和否定叉号；单独询问位置不足']
  ],
  where: [
    '询问一个东西的位置',
    ['应有询问位置的视觉提示，例如问号和指向不同方向的箭头，不能表示寻找失败']
  ],
  threeOClock: [
    '三点整',
    ['模拟钟表时针指向三，分针指向十二；不能用其他时间代替']
  ],
  injection: ['给人打针', ['能看出注射动作；只有一支针筒或刺痛表情不足']],
  repetition: [
    '把同一件事再做一次',
    ['应有清楚的重复动作；只有一个无法判断是重复或返回的箭头不足']
  ]
};

export function isPublicPictogramReviewIntent(intent) {
  return Object.values(INTENTS).some(([meaning]) => meaning === intent);
}

function reviewScope([intent, criticalFeatures]) {
  return { intent, criticalFeatures };
}

// Keep arbitrary dictated text, names and labels on-device. Only translated
// public meanings in this table are sent to the image provider.
export function receiverVisualIntent(token, sourceText) {
  const word = String(token || '').trim();
  const source = String(sourceText || '');
  if (word === '开窗') return reviewScope(INTENTS.openWindow);
  if (word === '叫' && /(?:帮我|请你|去)叫/u.test(source))
    return reviewScope(INTENTS.callPerson);
  if (word === '糖果') return reviewScope(INTENTS.candy);
  if (word === '眼镜盒') return reviewScope(INTENTS.glassesCase);
  if (word === '眼镜' && /眼镜盒/u.test(source))
    return reviewScope(INTENTS.glasses);
  if (/^(?:三|3)点(?:整|钟)?$/u.test(word) && /三点|3点/u.test(source))
    return reviewScope(INTENTS.threeOClock);
  if (word === '打针') return reviewScope(INTENTS.injection);
  if (word === '再' && /再(?:做|吃|喝|来|用|量|试)/u.test(source))
    return reviewScope(INTENTS.repetition);
  return null;
}

export function expressionVisualIntent(sentence, image) {
  const meaning = String(sentence || '')
    .trim()
    .replace(/[。.?？!！]$/u, '');
  if (image === '/symbols/cboard/cannot_find.svg' && /找不到$/u.test(meaning))
    return reviewScope(INTENTS.cannotFind);
  if (image === '/symbols/mulberry/where.svg' && /在哪里$/u.test(meaning))
    return reviewScope(INTENTS.where);
  const meanings = {
    找眼镜盒: INTENTS.glassesCase,
    找眼镜: INTENTS.glasses,
    要上厕所: INTENTS.toilet,
    需要卫生纸: INTENTS.toiletPaper,
    现在要上厕所: INTENTS.urgentToilet,
    可以等一下再上厕所: INTENTS.waitForToilet
  };
  return Object.prototype.hasOwnProperty.call(meanings, meaning)
    ? reviewScope(meanings[meaning])
    : null;
}

export async function reviewClarificationContrast(
  options,
  { review, isCurrent }
) {
  if (
    options.length < 2 ||
    options.some(option => !option.reviewedOutput?.length)
  )
    return [];
  const commonImages = new Set(
    options[0].reviewedOutput
      .map(card => card.image)
      .filter(image =>
        options.every(option =>
          option.reviewedOutput.some(card => card.image === image)
        )
      )
  );
  const contrasts = options.map(option => {
    const pictures = option.reviewedOutput.filter(
      card => !commonImages.has(card.image)
    );
    return {
      scope: expressionVisualIntent(option.sentence, pictures[0]?.image),
      pictures
    };
  });
  // Review a distinctive card (such as a box after the shared 'find' card).
  // This does not verify the meaning of a novel multi-card combination or of
  // an arrow rendered over the base image in the patient interface.
  if (contrasts.some(({ scope, pictures }) => !scope || pictures.length !== 1))
    return [];
  const results = await Promise.all(
    contrasts.map(async ({ pictures, scope }, index) => {
      try {
        const checked = await review(pictures, scope, isCurrent);
        return checked.length ? { optionIndex: index, ...checked[0] } : null;
      } catch (_) {
        return null;
      }
    })
  );
  return isCurrent() ? results.filter(Boolean) : [];
}

function isPathWithoutTraversal(value) {
  return !value.split('/').some(segment => segment === '.' || segment === '..');
}

export function getPublicReviewImageReference(
  picture,
  { pageUrl, apiBase } = {}
) {
  if (
    !picture ||
    picture.personId ||
    picture.textOnly ||
    isPrivatePerson(picture) ||
    picture.source?.provider === 'device-private'
  )
    return null;
  const uri = String(picture.image || '');
  if (
    !uri ||
    /[%\\\x00-\x20]/u.test(uri) ||
    !isPathWithoutTraversal(uri) ||
    uri.startsWith('//')
  )
    return null;
  try {
    const page = new URL(pageUrl);
    const api = new URL(apiBase, page);
    const image = new URL(uri, page);
    if (
      !['http:', 'https:'].includes(image.protocol) ||
      image.username ||
      image.password ||
      image.hash ||
      image.search
    )
      return null;
    if (image.origin === page.origin && PACKAGED_IMAGE.test(image.pathname)) {
      return { id: image.pathname, href: image.href, packaged: true };
    }
    if (image.origin !== api.origin) return null;
    const prefix = api.pathname.replace(/\/$/, '');
    const id = image.pathname.slice(prefix.length);
    return image.pathname.startsWith(`${prefix}/`) &&
      PUBLIC_PROXY_IMAGE.test(id)
      ? { id, href: image.href, packaged: false }
      : null;
  } catch (_) {
    return null;
  }
}

export async function sha256ReviewImage(
  buffer,
  subtle = globalThis.crypto?.subtle
) {
  if (!subtle || !buffer?.byteLength || buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new Error('Cannot verify image bytes');
  }
  const digest = await subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

async function getReviewImageBytes(
  reference,
  { fetchImage, findImage, signal }
) {
  const cached = reference.packaged && (await findImage(reference.href));
  if (signal.aborted) throw new Error('Public image check timed out');
  const response =
    cached ||
    (await fetchImage(reference.href, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal
    }));
  const mime = (response.headers.get('Content-Type') || '')
    .split(';', 1)[0]
    .trim();
  if (
    !response.ok ||
    !PUBLIC_IMAGE_TYPE.test(mime) ||
    Number(response.headers.get('Content-Length')) > MAX_IMAGE_BYTES
  ) {
    throw new Error('Public image unavailable');
  }
  return response.arrayBuffer();
}

const cleanHash = value => {
  const hash = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return HASH.test(hash) ? hash : '';
};
const cleanVersion = value => (typeof value === 'string' ? value.trim() : '');
const invalidReview = (reason, details = {}) => ({
  valid: false,
  reason,
  requiresReReview: true,
  review: null,
  ...details
});

export function validatePictogramVisualReview(
  review,
  picture,
  { currentSha256, currentAssetVersion } = {}
) {
  if (!review || !picture || review.id !== picture.id)
    return invalidReview(!review ? 'missing-review' : 'picture-id-mismatch');
  if (!review.image || !picture.image || review.image !== picture.image)
    return invalidReview('image-url-changed');
  const rawDigest =
    currentSha256 !== undefined
      ? currentSha256
      : picture.sha256 !== undefined
      ? picture.sha256
      : picture.imageSha256 !== undefined
      ? picture.imageSha256
      : picture.contentSha256;
  let actualSha256 = '';
  if (rawDigest !== undefined && rawDigest !== null) {
    actualSha256 = cleanHash(rawDigest);
    if (!actualSha256) {
      return invalidReview('invalid-image-digest');
    }
  }
  if (
    typeof review.sha256 !== 'string' ||
    !HASH.test(review.sha256) ||
    (actualSha256 && actualSha256 !== review.sha256)
  )
    return invalidReview('image-digest-changed', {
      expectedSha256: review.sha256,
      actualSha256
    });
  const rawAssetVersion =
    currentAssetVersion !== undefined
      ? currentAssetVersion
      : picture.assetVersion !== undefined
      ? picture.assetVersion
      : picture.revision;
  let actualAssetVersion = '';
  if (rawAssetVersion !== undefined && rawAssetVersion !== null) {
    if (typeof rawAssetVersion !== 'string' || !rawAssetVersion.trim()) {
      return invalidReview('invalid-asset-version');
    }
    actualAssetVersion = rawAssetVersion.trim();
  }
  const expectedAssetVersion = cleanVersion(review.assetVersion);
  if (actualAssetVersion !== expectedAssetVersion)
    return invalidReview('asset-version-changed', {
      expectedAssetVersion,
      actualAssetVersion
    });
  // Catalog metadata may survive a replacement at the same URL. Only an
  // explicit digest of the bytes being used can make a stored verdict current.
  if (!cleanHash(currentSha256))
    return invalidReview('image-digest-unavailable');
  return { valid: true, reason: 'verified', requiresReReview: false, review };
}

export async function verifyStoredVisualReviewAgainstBytes(
  picture,
  review,
  bytes,
  { hashImage = sha256ReviewImage, currentAssetVersion } = {}
) {
  try {
    const type = Object.prototype.toString.call(bytes);
    if (
      !['[object ArrayBuffer]', '[object Uint8Array]'].includes(type) ||
      !bytes.byteLength
    )
      return invalidReview('image-digest-unavailable');
    const currentSha256 = cleanHash(await hashImage(bytes));
    if (currentSha256)
      return validatePictogramVisualReview(review, picture, {
        currentSha256,
        currentAssetVersion
      });
  } catch (_) {
    return invalidReview('image-digest-unavailable');
  }
  return invalidReview('image-digest-unavailable');
}

export async function readReviewedPictogramImage(
  picture,
  review,
  download,
  readImage
) {
  const bytes = review
    ? await download(picture, { fresh: true })
    : await download(picture);
  if (
    review &&
    !(await verifyStoredVisualReviewAgainstBytes(
      picture,
      review,
      await bytes.arrayBuffer()
    )).valid
  ) {
    throw new Error('The reviewed picture changed before confirmation');
  }
  const image = await readImage(bytes);
  if (!/^data:image\/(png|jpeg|gif|webp);base64,/.test(image)) {
    throw new Error('Image bytes unavailable');
  }
  return image;
}

async function readReviewCandidate(
  reference,
  { fetchImage, findImage, hashImage, isCurrent }
) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise(resolve => {
    timer = setTimeout(
      () => {
        controller.abort();
        resolve(null);
      },
      reference.packaged ? PACKAGED_IMAGE_TIMEOUT_MS : PROXY_IMAGE_TIMEOUT_MS
    );
  });
  const checked = getReviewImageBytes(reference, {
    fetchImage,
    findImage,
    signal: controller.signal
  }).then(async bytes => {
    if (controller.signal.aborted || !isCurrent()) return null;
    const assetVersion = cleanVersion(reference.picture.assetVersion);
    return {
      id: reference.id,
      sha256: await hashImage(bytes),
      ...(assetVersion ? { assetVersion } : {})
    };
  });
  try {
    return await Promise.race([checked, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export function reconcilePublicPictogramReviews(submitted, payload) {
  if (
    !Array.isArray(payload?.reviews) ||
    payload.reviews.length !== submitted.length
  )
    return [];
  const expected = new Map(
    submitted.map(candidate => [candidate.id, candidate])
  );
  const accepted = [];
  for (const review of payload.reviews) {
    const candidate = expected.get(review?.id);
    if (
      !review ||
      !HASH.test(review.sha256) ||
      candidate?.sha256 !== review.sha256 ||
      !VERDICTS.has(review.verdict) ||
      typeof review.observed !== 'string'
    )
      return [];
    expected.delete(review.id);
    const assetVersion = cleanVersion(candidate.assetVersion);
    accepted.push({
      id: review.id,
      sha256: review.sha256,
      verdict: review.verdict,
      ...(assetVersion ? { assetVersion } : {})
    });
  }
  return accepted;
}

export async function reviewPublicPictograms(
  pictures,
  scope,
  {
    pageUrl,
    apiBase,
    requestReview,
    isCurrent = () => true,
    fetchImage = globalThis.fetch,
    findImage = findLocalImageResponse,
    hashImage = sha256ReviewImage
  } = {}
) {
  if (!scope || !Array.isArray(pictures) || !isCurrent()) return [];
  const byId = new Map();
  for (const picture of pictures) {
    const reference = getPublicReviewImageReference(picture, {
      pageUrl,
      apiBase
    });
    if (reference && !byId.has(reference.id) && byId.size < MAX_CANDIDATES) {
      byId.set(reference.id, { ...reference, picture });
    }
  }
  if (!byId.size) return [];

  const results = await Promise.allSettled(
    [...byId.values()].map(reference =>
      readReviewCandidate(reference, {
        fetchImage,
        findImage,
        hashImage,
        isCurrent
      })
    )
  );
  const available = results
    .filter(result => result.status === 'fulfilled' && result.value)
    .map(result => result.value);
  if (!available.length || !isCurrent()) return [];

  try {
    const timeout = available.some(candidate =>
      PUBLIC_PROXY_IMAGE.test(candidate.id)
    )
      ? PROXY_REVIEW_TIMEOUT_MS
      : PACKAGED_REVIEW_TIMEOUT_MS;
    const response = await requestReview(
      {
        ...scope,
        candidates: available.map(({ id, sha256 }) => ({ id, sha256 }))
      },
      { timeout, isCurrent }
    );
    if (!isCurrent()) return [];
    return reconcilePublicPictogramReviews(available, response).map(review => {
      const { picture } = byId.get(review.id);
      return {
        id: picture.id,
        image: picture.image,
        sha256: review.sha256,
        verdict: review.verdict,
        ...(review.assetVersion ? { assetVersion: review.assetVersion } : {})
      };
    });
  } catch (_) {
    return [];
  }
}
