import {
  getPublicReviewImageReference,
  receiverVisualIntent,
  reconcilePublicPictogramReviews,
  reviewClarificationContrast,
  reviewPublicPictograms
} from './pictogramVisualReview';
import { createCommunicationRepository } from './repository';
import {
  getMissingTokenSuggestions,
  getMissingTokenVisualReview,
  reviewMissingTokenRecord
} from './missingTokens';

const addresses = {
  pageUrl: 'http://localhost:3000/board',
  apiBase: 'http://localhost:3000/api/'
};
const firstHash = '1'.repeat(64);
const secondHash = '2'.repeat(64);
const publicPicture = (id, number) => ({
  id,
  label: '开窗',
  image: `http://localhost:3000/api/pictograms/arasaac/${number}/image`,
  source: {
    provider: 'arasaac',
    originalId: String(number),
    name: 'ARASAAC',
    license: 'CC BY-NC-SA 4.0',
    sourceUrl: `https://arasaac.org/pictograms/${number}`
  }
});

test('uses only exact browser public asset and API proxy references', () => {
  const picture = publicPicture('window', 123);
  expect(getPublicReviewImageReference(picture, addresses)).toEqual({
    id: '/pictograms/arasaac/123/image',
    href: picture.image,
    packaged: false
  });
  expect(
    getPublicReviewImageReference(
      { image: '/symbols/tuyujia/toilet-now.png' },
      addresses
    )
  ).toEqual({
    id: '/symbols/tuyujia/toilet-now.png',
    href: 'http://localhost:3000/symbols/tuyujia/toilet-now.png',
    packaged: true
  });
  [
    { ...picture, personId: 'private' },
    { ...picture, image: 'http://other.test/api/pictograms/arasaac/123/image' },
    { ...picture, image: `${picture.image}?other=true` },
    { ...picture, image: '/symbols/mulberry/../tuyujia/toilet-now.png' },
    { ...picture, image: 'http://localhost:3000/private/123.png' },
    { ...picture, image: 'data:image/png;base64,AQID' }
  ].forEach(candidate =>
    expect(getPublicReviewImageReference(candidate, addresses)).toBeNull()
  );
});

test('unknown terms stay local and known scope contains no raw utterance or names', () => {
  expect(receiverVisualIntent('张某', '请叫张某过来')).toBeNull();
  const scope = receiverVisualIntent('叫', '请帮我叫张某过来');
  expect(scope.intent).toBe('叫另一个人过来');
  expect(JSON.stringify(scope)).not.toContain('张某');
});

test('uses only the verified public candy criteria for the exact missing word', () => {
  const scope = receiverVisualIntent('糖果', '请问王示例想不想吃糖果？');
  expect(scope).toEqual({
    intent: '一颗糖果',
    criticalFeatures: [
      '能直接辨认一颗糖果，例如糖块或两端拧紧糖纸的包装。单独的容器与倒入液体的动作不足。'
    ]
  });
  expect(receiverVisualIntent('王示例', '请问王示例想不想吃糖果？')).toBeNull();
  expect(receiverVisualIntent('糖果原液', '请给我糖果原液')).toBeNull();
});

test('reviews distinct pictures with the same labels and joins the exact ID and hash', async () => {
  const first = publicPicture('closed-window', 123);
  const second = publicPicture('opening-window', 456);
  const fetchImage = jest.fn().mockResolvedValue({
    headers: {
      get: header => (header === 'Content-Type' ? 'image/png' : null)
    },
    ok: true,
    arrayBuffer: async () => new Uint8Array([4]).buffer
  });
  const requestReview = jest.fn(async ({ candidates }) => ({
    reviews: candidates.map((candidate, index) => ({
      ...candidate,
      verdict: index ? 'match' : 'conflict',
      observed: '窗户'
    }))
  }));
  const reviews = await reviewPublicPictograms(
    [first, second],
    receiverVisualIntent('开窗', '请帮我开窗'),
    {
      ...addresses,
      fetchImage,
      hashImage: jest
        .fn()
        .mockResolvedValueOnce(firstHash)
        .mockResolvedValueOnce(secondHash),
      requestReview
    }
  );
  expect(fetchImage).toHaveBeenCalledTimes(2);
  expect(requestReview).toHaveBeenCalledWith(
    expect.objectContaining({
      candidates: [
        { id: '/pictograms/arasaac/123/image', sha256: firstHash },
        { id: '/pictograms/arasaac/456/image', sha256: secondHash }
      ]
    }),
    { timeout: 12000, isCurrent: expect.any(Function) }
  );
  expect(reviews).toEqual([
    {
      id: first.id,
      image: first.image,
      sha256: firstHash,
      verdict: 'conflict'
    },
    { id: second.id, image: second.image, sha256: secondHash, verdict: 'match' }
  ]);
});

function imageResponse() {
  return {
    headers: { get: name => (name === 'Content-Type' ? 'image/png' : null) },
    ok: true,
    arrayBuffer: async () => new Uint8Array([1]).buffer
  };
}

test('reviews a slow API-proxied image without extending the bundled-image deadline', async () => {
  jest.useFakeTimers();
  try {
    const picture = publicPicture('opening-window', 11162);
    const packaged = {
      id: 'packaged',
      image: '/symbols/tuyujia/toilet-now.png'
    };
    const signals = new Map();
    const fetchImage = jest.fn((href, { signal }) => {
      signals.set(href, signal);
      return new Promise(resolve => {
        if (href === picture.image)
          setTimeout(() => resolve(imageResponse()), 4732);
      });
    });
    const requestReview = jest.fn(async ({ candidates }) => ({
      reviews: candidates.map(candidate => ({
        ...candidate,
        verdict: 'match',
        observed: '打开窗户'
      }))
    }));
    const result = reviewPublicPictograms(
      [packaged, picture],
      receiverVisualIntent('开窗', '请帮我开窗'),
      {
        ...addresses,
        fetchImage,
        findImage: async () => null,
        hashImage: async () => firstHash,
        requestReview
      }
    );
    await Promise.resolve();
    jest.advanceTimersByTime(2500);
    expect(signals.get(`http://localhost:3000${packaged.image}`).aborted).toBe(
      true
    );
    expect(signals.get(picture.image).aborted).toBe(false);
    expect(requestReview).not.toHaveBeenCalled();

    jest.advanceTimersByTime(2232);
    await expect(result).resolves.toEqual([
      {
        id: picture.id,
        image: picture.image,
        sha256: firstHash,
        verdict: 'match'
      }
    ]);
    expect(requestReview).toHaveBeenCalledWith(
      expect.objectContaining({
        candidates: [
          { id: '/pictograms/arasaac/11162/image', sha256: firstHash }
        ]
      }),
      { timeout: 12000, isCurrent: expect.any(Function) }
    );
  } finally {
    jest.useRealTimers();
  }
});

test('keeps the shorter review deadline when only a packaged image is submitted', async () => {
  const packaged = { id: 'packaged', image: '/symbols/tuyujia/toilet-now.png' };
  const unavailable = publicPicture('unavailable', 11162);
  const requestReview = jest.fn().mockResolvedValue({ reviews: [] });
  await reviewPublicPictograms(
    [packaged, unavailable],
    receiverVisualIntent('开窗', '请帮我开窗'),
    {
      ...addresses,
      findImage: async () => imageResponse(),
      fetchImage: async () => {
        throw new Error('Unavailable image');
      },
      hashImage: async () => firstHash,
      requestReview
    }
  );
  expect(requestReview).toHaveBeenCalledWith(
    expect.objectContaining({
      candidates: [{ id: packaged.image, sha256: firstHash }]
    }),
    { timeout: 6500, isCurrent: expect.any(Function) }
  );
});

test('bounds a stuck API proxy and skips provider review when image bytes arrive for a stale context', async () => {
  jest.useFakeTimers();
  try {
    const picture = publicPicture('opening-window', 11162);
    const getScope = () => receiverVisualIntent('开窗', '请帮我开窗');
    const requestReview = jest.fn();
    const hashImage = jest.fn(async () => firstHash);
    let signal;
    const hung = reviewPublicPictograms([picture], getScope(), {
      ...addresses,
      requestReview,
      hashImage,
      fetchImage: (_, options) => {
        signal = options.signal;
        return new Promise(() => {});
      }
    });
    jest.advanceTimersByTime(8999);
    expect(signal.aborted).toBe(false);
    jest.advanceTimersByTime(1);
    expect(signal.aborted).toBe(true);
    await expect(hung).resolves.toEqual([]);

    let current = true;
    const stale = reviewPublicPictograms([picture], getScope(), {
      ...addresses,
      requestReview,
      hashImage,
      isCurrent: () => current,
      fetchImage: () =>
        new Promise(resolve => setTimeout(() => resolve(imageResponse()), 4732))
    });
    jest.advanceTimersByTime(2500);
    current = false;
    jest.advanceTimersByTime(2232);
    await expect(stale).resolves.toEqual([]);
    expect(hashImage).not.toHaveBeenCalled();
    expect(requestReview).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

test('rejects incomplete, stale and unexpected image identities', () => {
  const first = { id: 'first', sha256: firstHash };
  const second = { id: 'second', sha256: secondHash };
  const checked = candidate => ({
    ...candidate,
    verdict: 'match',
    observed: 'visible'
  });
  expect(
    reconcilePublicPictogramReviews([first, second], {
      reviews: [checked(second)]
    })
  ).toEqual([]);
  expect(
    reconcilePublicPictogramReviews([first, second], {
      reviews: [checked(first), checked(first)]
    })
  ).toEqual([]);
  expect(
    reconcilePublicPictogramReviews([first], {
      reviews: [checked({ ...first, sha256: secondHash })]
    })
  ).toEqual([]);
  expect(
    reconcilePublicPictogramReviews([first], { reviews: [checked(second)] })
  ).toEqual([]);
});

test('drops delayed output after the active context changes', async () => {
  let current = true;
  const result = await reviewPublicPictograms(
    [publicPicture('window', 123)],
    receiverVisualIntent('开窗', '开窗'),
    {
      ...addresses,
      fetchImage: async () => ({
        headers: {
          get: header => (header === 'Content-Type' ? 'image/png' : null)
        },
        ok: true,
        arrayBuffer: async () => new Uint8Array([1]).buffer
      }),
      hashImage: async () => firstHash,
      isCurrent: () => current,
      requestReview: async ({ candidates }) => {
        current = false;
        return {
          reviews: [{ ...candidates[0], verdict: 'match', observed: '一扇窗' }]
        };
      }
    }
  );
  expect(result).toEqual([]);
});

test('does not claim that a base tile verifies a rendered transfer arrow', async () => {
  const review = jest.fn();
  const result = await reviewClarificationContrast(
    [
      {
        sentence: '我把勺子递给你。',
        reviewedOutput: [{ image: '/symbols/mulberry/give_,_to.svg' }]
      },
      {
        sentence: '你把勺子递给我。',
        reviewedOutput: [{ image: '/symbols/mulberry/give_,_to.svg' }]
      }
    ],
    { review, isCurrent: () => true }
  );
  expect(review).not.toHaveBeenCalled();
  expect(result).toEqual([]);
});

test('reviews the distinguishing object after the shared find card', async () => {
  const find = { image: '/symbols/arasaac/find.png' };
  const objects = [
    { id: 'box', image: '/symbols/tuyujia/eyeglasses-case.png' },
    { id: 'glasses', image: '/symbols/mulberry/glasses.svg' }
  ];
  const review = jest.fn(async ([picture], scope) => [
    {
      id: picture.id,
      verdict: scope.intent === '眼镜盒' ? 'match' : 'uncertain'
    }
  ]);
  const result = await reviewClarificationContrast(
    [
      { sentence: '找眼镜盒。', reviewedOutput: [find, objects[0]] },
      { sentence: '找眼镜。', reviewedOutput: [find, objects[1]] }
    ],
    { review, isCurrent: () => true }
  );
  expect(review.mock.calls.map(([pictures]) => pictures)).toEqual(
    objects.map(object => [object])
  );
  expect(result).toEqual([
    { optionIndex: 0, id: 'box', verdict: 'match' },
    { optionIndex: 1, id: 'glasses', verdict: 'uncertain' }
  ]);
});

test('reviews only the two standalone search operators around the shared object', async () => {
  const object = { image: '/symbols/mulberry/hearing_aid_1.svg' };
  const cannotFind = { image: '/symbols/cboard/cannot_find.svg' };
  const where = { image: '/symbols/mulberry/where.svg' };
  const review = jest.fn(async () => []);
  await reviewClarificationContrast(
    [
      { sentence: '助听器找不到。', reviewedOutput: [object, cannotFind] },
      { sentence: '助听器在哪里？', reviewedOutput: [object, where] }
    ],
    { review, isCurrent: () => true }
  );
  expect(
    review.mock.calls.map(([pictures, scope]) => [pictures, scope.intent])
  ).toEqual([
    [[cannotFind], '没找到要找的东西'],
    [[where], '询问一个东西的位置']
  ]);
});

test('keeps reviewed bytes and hides a conflict after changing context and reloading', () => {
  const original = process.env.REACT_APP_CARE_VISUAL_LOOKUP;
  process.env.REACT_APP_CARE_VISUAL_LOOKUP = 'true';
  try {
    const first = publicPicture('closed-window', 123);
    const second = publicPicture('opening-window', 456);
    const source = '帮我开窗';
    const [record] = reviewMissingTokenRecord(
      [{ id: 'token', normalizedToken: '开窗' }],
      'token',
      {
        status: 'suggested',
        suggestedPictograms: [first, second],
        contextualVisualReview: {
          intent: '把窗户打开',
          reviews: [
            {
              id: first.id,
              image: first.image,
              sha256: firstHash,
              verdict: 'conflict'
            },
            {
              id: second.id,
              image: second.image,
              sha256: secondHash,
              verdict: 'uncertain'
            }
          ]
        }
      }
    );
    expect(
      getMissingTokenSuggestions(record, source).map(item => item.id)
    ).toEqual([second.id]);
    expect(getMissingTokenVisualReview(record, second)).toBeNull();
    expect(getMissingTokenVisualReview(record, second, { currentSha256: secondHash }).verdict).toBe(
      'uncertain'
    );
    expect(
      getMissingTokenSuggestions(record, '另一句').map(item => item.id)
    ).toEqual([second.id]);
    expect(record.status).toBe('suggested');

    const data = new Map();
    const storage = {
      getItem: key => data.get(key) || null,
      setItem: (key, value) => data.set(key, value),
      removeItem: key => data.delete(key)
    };
    createCommunicationRepository({ storage }).overwriteMissingTokens([record]);
    const [restored] = createCommunicationRepository({
      storage
    }).loadMissingTokens();
    expect(restored.contextualVisualReview).toEqual(
      record.contextualVisualReview
    );
    expect(
      getMissingTokenSuggestions(restored, source).map(item => item.id)
    ).toEqual([second.id]);
    expect(
      getMissingTokenSuggestions(restored, '另一句').map(item => item.id)
    ).toEqual([second.id]);
    expect(getMissingTokenVisualReview(restored, second, { currentSha256: secondHash }).sha256).toBe(
      secondHash
    );
  } finally {
    if (original === undefined) delete process.env.REACT_APP_CARE_VISUAL_LOOKUP;
    else process.env.REACT_APP_CARE_VISUAL_LOOKUP = original;
  }
});

test('computes contrast visual intent for glasses only when distinguished from glasses case', () => {
  expect(receiverVisualIntent('眼镜盒', '请找眼镜盒，不是眼镜')).toEqual({
    intent: '眼镜盒',
    criticalFeatures: ['要看得到用于装眼镜的盒子；单独一副眼镜不是眼镜盒']
  });
  expect(receiverVisualIntent('眼镜', '找眼镜，不是眼镜盒')).toEqual({
    intent: '眼镜',
    criticalFeatures: ['重点是眼镜本身，不是装眼镜的盒子']
  });
  expect(receiverVisualIntent('眼镜', '帮我找眼镜')).toBeNull();
});
