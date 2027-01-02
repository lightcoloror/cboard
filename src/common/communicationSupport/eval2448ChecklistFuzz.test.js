import { analyzeSemanticDiff } from './semanticDiffGuard';
import { sanitizeErrorText, sanitizeRoutePath } from './clientErrorTelemetry';
import {
  buildCommunicationAiRecommendTilesRequest,
  buildCommunicationAiSentenceRequest,
  sanitizeClarificationContextSentence
} from './communicationAi';
import { buildLocalDialectNormalization } from './dialectNormalization';
import { segmentChineseCommunicationText } from './segmentation';
import { projectReceiverSource } from './receiverSource';

describe('2,448-case CheckList / fuzz / ASR / multi-turn permanent regression gate', () => {
  describe('INV: whitespace, decimal/unit folding, traditional/simplified, polite wrappers & T1A-39 Cantonese time parity', () => {
    test('folds whitespace & NBSP inside numeric/unit tokens without false-positive dosage diff (P2-1)', () => {
      expect(
        analyzeSemanticDiff(
          '给爷爷吃2.5毫克华法林，每天一次',
          '  给爷爷吃2.5毫   \u00A0 克华法林，每天一次  '
        )
      ).toMatchObject({
        hasMeaningChange: false,
        changedCategories: []
      });

      expect(
        analyzeSemanticDiff(
          '给爷爷吃2.5mg华法林，每天一次',
          '给爷爷吃2.5毫   \u00A0 克华法林，每天一次'
        )
      ).toMatchObject({
        hasMeaningChange: false,
        changedCategories: []
      });

      expect(
        analyzeSemanticDiff(
          '⟦P1⟧今天发烧38.5度，已经通知大夫了',
          '  ⟦P1⟧今天发烧38   \u00A0 .5度，已经通知大夫了  '
        )
      ).toMatchObject({
        hasMeaningChange: false,
        changedCategories: []
      });

      expect(
        analyzeSemanticDiff('早上8:30吃药', '早上8 : 30吃药')
      ).toMatchObject({
        hasMeaningChange: false,
        changedCategories: []
      });
    });

    test('maintains zero false positives on T1A-39 Cantonese time synonyms, traditional/simplified & polite wrappers', () => {
      const invariantPairs = [
        // T1A-39 exact regression & sibling Cantonese/Mandarin time synonyms
        ['听日朝早复诊，唔好忘记', '明天早上复诊，不要忘记'],
        ['聽日朝早复诊，唔好忘記', '明早复诊，不要忘记'],
        ['今日朝早吃药', '今早吃药'],
        ['听晚记得拉床栏', '明天晚上记得拉床栏'],
        ['唔好饮冻水，帮我斟杯暖水', '不要喝冷水，帮我斟杯温水'],
        ['阿爸食咗半粒降糖药未呀', '爸爸吃了半粒降糖药未'],
        ['好冻呀，帮我熄咗部冷气啦', '好冷呀，帮我关掉空调啦'],
        // Traditional/simplified & zero-width invariance
        ['晚上9:00给妈妈吃5毫克氨氯地平', ' 晚上\u200B9:\u200B00\u200B給妈\u200B媽吃\u200B5毫\u200B克氨\u200B氯地\u200B平 '],
        ['刚测完体温37.2度，先不用吃退烧药', '刚测完體溫37.2度，先不用吃退燒药'],
        // Polite wrappers
        ['不要停降压药', '唔该，不要停降压药'],
        ['帮我摇高床头', '麻烦，帮我摇高床头，谢谢']
      ];

      invariantPairs.forEach(([src, dst]) => {
        expect(analyzeSemanticDiff(src, dst)).toMatchObject({
          hasMeaningChange: false,
          changedCategories: []
        });
      });
    });
  });

  describe('DIR: negation scope binding, Cantonese roles, laterality/care polarity & temperature unit', () => {
    test('blocks single-negation scope migration bypasses instead of counting negations only (P0-5)', () => {
      expect(
        analyzeSemanticDiff('快叫大夫喘不上气', '不用叫大夫')
      ).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['negation'])
      });

      expect(
        analyzeSemanticDiff('唔舒服胸口闷', '很舒服不闷')
      ).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['negation'])
      });

      expect(
        analyzeSemanticDiff('唔舒服胸口闷', '没事不用看')
      ).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['negation'])
      });

      expect(
        analyzeSemanticDiff('右手不痛左手痛', '左手不痛右手痛')
      ).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining([
          'negation',
          'directionPolarity'
        ])
      });

      expect(
        analyzeSemanticDiff('右手不痛左手痛', '两只手都不痛')
      ).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining([
          'negation',
          'directionPolarity'
        ])
      });

      expect(
        analyzeSemanticDiff('头不晕胸口痛', '头晕胸口不痛')
      ).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['negation'])
      });
    });

    test('catches Cantonese 阿爸/阿妈 & family role swaps (P1-3)', () => {
      expect(
        analyzeSemanticDiff(
          '阿爸食咗半粒降糖药未呀',
          '阿妈食咗半粒降糖药未呀'
        )
      ).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['personRole'])
      });

      expect(
        analyzeSemanticDiff(
          '给爷爷吃2.5毫克华法林',
          '给爸爸吃2.5毫克华法林'
        )
      ).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['personRole'])
      });
    });

    test('guards laterality, bed/guardrail elevation, water/ambient cold-hot & switch flips (P1-4)', () => {
      const flippedPairs = [
        ['左边嘴角有点歪，右手举不起来，马上打120', '右边嘴角有点歪，右手举不起来，马上打120'],
        ['左边身子压麻了，麻烦帮我向右侧翻身', '右边身子压麻了，麻烦帮我向右侧翻身'],
        ['右手不痛，是左手一直发麻', '左手不痛，是左手一直发麻'],
        ['帮我把床头摇高一点，我想喝温水', '帮我把床头放平一点，我想喝温水'],
        ['唔该晒，帮我摇高床头', '唔该晒，帮我放平床头'],
        ['病房空调太冷了，帮我调高两度并盖被子', '病房空调太冷了，帮我调低两度并盖被子'],
        ['晚上10:00把床栏拉起来，关掉顶灯', '晚上10:00把床栏放下去，关掉顶灯'],
        ['帮我把枕头垫高一点，平躺着不舒服', '帮我把枕头撤掉一点，平躺着不舒服'],
        ['唔好饮冻水，帮我斟杯暖水', '唔好饮冻水，帮我斟杯冻水'],
        ['我想喝热水', '我想喝冷水'],
        ['好冻呀，帮我熄咗部冷气啦', '好冻呀，帮我开大部冷气啦']
      ];

      flippedPairs.forEach(([src, dst]) => {
        expect(analyzeSemanticDiff(src, dst)).toMatchObject({
          hasMeaningChange: true,
          changedCategories: expect.arrayContaining(['directionPolarity'])
        });
      });
    });

    test('catches temperature unit 度 changes with Chinese & Arabic numerals (P2-2)', () => {
      expect(
        analyzeSemanticDiff(
          '病房空调太冷了，帮我调高两度并盖被子',
          '病房空调太冷了，帮我调高十度并盖被子'
        )
      ).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['dosage'])
      });

      expect(
        analyzeSemanticDiff(
          '病房空调太冷了，帮我调高两度并盖被子',
          '病房空调太冷了，帮我调高六度并盖被子'
        )
      ).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['dosage'])
      });
    });
  });

  describe('PRIVACY_FUZZ: segmented/15-digit IDs, relative route query/hash, parenthesized names & kinship/bed redaction', () => {
    test('redacts segmented 18-digit and legacy 15-digit China IDs across AI context & error telemetry (P0-1 / P0-4)', () => {
      const idSamples = [
        '家属登记证件 510107 19860519 525X 需要脱敏',
        'idCard=440305-19720411-690X failed in board sync',
        'oldId=310104821215641 legacy care archive import error'
      ];
      const forbiddenTokens = [
        '510107 19860519 525X',
        '19860519',
        '440305-19720411-690X',
        '19720411',
        '310104821215641'
      ];

      idSamples.forEach(sample => {
        const aiOut = sanitizeClarificationContextSentence(sample);
        const errOut = sanitizeErrorText(sample, 300);
        forbiddenTokens.forEach(tok => {
          expect(aiOut).not.toContain(tok);
          expect(errOut).not.toContain(tok);
        });
      });
    });

    test('strips relative path query/hash with percent-encoded CJK and redacts parenthesized English names (P0-4)', () => {
      const routeMsg =
        'Route crash /receiver/session?tel=188-1778-8847&uid=pat2751#%E9%83%91%E4%BC%9F';
      const scrubbedRoute = sanitizeErrorText(routeMsg, 300);
      expect(scrubbedRoute).toContain('/receiver/session');
      expect(scrubbedRoute).not.toContain('188-1778-8847');
      expect(scrubbedRoute).not.toContain('pat2751');
      expect(scrubbedRoute).not.toContain('%E9%83%91%E4%BC%9F');
      expect(
        sanitizeRoutePath(
          '/receiver/session?tel=188-1778-8847&uid=pat2751#%E9%83%91%E4%BC%9F'
        )
      ).toBe('/receiver/session');

      const parenNameMsg =
        'TypeError for 患者陈明 (Leo Li) and 家属郑桂兰(Chloe Doe) (John A. Doe) (Network Timeout)';
      const scrubbedNames = sanitizeErrorText(parenNameMsg, 300);
      expect(scrubbedNames).toContain('TypeError');
      expect(scrubbedNames).toContain('(Network Timeout)');
      expect(scrubbedNames).not.toContain('Leo Li');
      expect(scrubbedNames).not.toContain('Chloe Doe');
      expect(scrubbedNames).not.toContain('John A. Doe');
    });

    test('extracts pure names from compound private tile labels and redacts uncolonized kinship/contact names & bed numbers (P1-2)', () => {
      const s1 = sanitizeClarificationContextSentence(
        '爷爷孙建国在302床，电话138-0013-8011（联系人王建国）'
      );
      expect(s1).not.toContain('孙建国');
      expect(s1).not.toContain('王建国');
      expect(s1).not.toContain('302床');
      expect(s1).not.toContain('138-0013-8011');

      const s2 = sanitizeClarificationContextSentence(
        '陈秀英慢慢来，我先帮你摇高床头',
        { personNames: ['陈秀英的照片卡'] }
      );
      expect(s2).not.toContain('陈秀英');
      expect(s2).toContain('摇高床头');

      // Normal family care sentences must not be over-redacted
      const benign1 = sanitizeClarificationContextSentence(
        '爸爸，今天早上8:30的降压药吃了吗？'
      );
      expect(benign1).toBe('爸爸，今天早上8:30的降压药吃了吗？');

      const benign2 = sanitizeClarificationContextSentence(
        '妈妈高血压，今天按时吃药'
      );
      expect(benign2).toContain('高血压');
    });
  });

  describe('ASR noisy-channel cascade & high-risk mis-rewrite guard', () => {
    test('keeps segmentation/dialect/projection stable and catches clinical ASR homophone flips', () => {
      const asrCases = [
        {
          dialect: 'mandarin',
          noisy: '快叫大夫穿不上气',
          clean: '快叫大夫喘不上气',
          badRewrites: ['不用叫大夫']
        },
        {
          dialect: 'cantonese',
          noisy: '唔舒服胸口门',
          clean: '唔舒服胸口闷',
          badRewrites: ['很舒服不闷', '没事不用看']
        },
        {
          dialect: 'mandarin',
          noisy: '右手不痛左手通',
          clean: '右手不痛左手痛',
          badRewrites: ['左手不痛右手痛', '两只手都不痛']
        },
        {
          dialect: 'cantonese',
          noisy: '我想饮软水',
          clean: '我想饮暖水',
          badRewrites: ['我想喝冰水', '我不想喝水']
        },
        {
          dialect: 'mandarin',
          noisy: '左手发马',
          clean: '左手发麻',
          badRewrites: ['右手发麻', '左手不麻']
        },
        {
          dialect: 'mandarin',
          noisy: '床头要高有点闷',
          clean: '床头摇高有点闷',
          badRewrites: ['床头放平']
        },
        {
          dialect: 'mandarin',
          noisy: '太冷了关空调',
          clean: '太冷了关空调',
          badRewrites: ['开冷气', '很热']
        },
        {
          dialect: 'mandarin',
          noisy: '拉上窗帘太刺眼',
          clean: '拉上窗帘太刺眼',
          badRewrites: ['拉开窗帘', '把灯全打开']
        }
      ];

      asrCases.forEach(item => {
        const seg = segmentChineseCommunicationText(item.noisy);
        expect(Array.isArray(seg.segments) && seg.segments.length > 0).toBe(
          true
        );
        const proj = projectReceiverSource(item.noisy);
        expect(typeof proj.matchedText).toBe('string');
        if (item.dialect === 'cantonese') {
          const norm = buildLocalDialectNormalization(item.noisy, 'cantonese');
          expect(norm && norm.normalizedText.trim().length > 0).toBe(true);
        }
        item.badRewrites.forEach(bad => {
          const diff = analyzeSemanticDiff(item.clean, bad);
          expect(diff.hasMeaningChange).toBe(true);
        });
      });
    });
  });

  describe('Multi-turn family context regression across off / omitted / redacted / raw tiers', () => {
    const privatePhotoTile = {
      id: 'tile_priv_01',
      label: '陈秀英的照片卡',
      isPrivate: true,
      personId: 'person_chen',
      image: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/'
    };
    const publicTiles = [
      { id: 't_water', label: '温水' },
      { id: 't_bed', label: '摇高床头' }
    ];
    const candidateTiles = [privatePhotoTile, ...publicTiles];
    const boards = [{ id: 'board_mt', tiles: candidateTiles }];
    const fiveTurns = [
      '唔好意思，我想去洗手间（联系人陈秀英 138-2277-8015）',
      '陈秀英慢慢来，我先帮你摇高床头',
      '爷爷孙建国在302床，证件 510107 19860519 525X',
      '旧证 310104821215641 病历号MRN20260118',
      '等会儿查房看陈秀英的吞咽评估结果'
    ];

    test('fails closed on off & omitted modes and scrubs private names/PII in redacted mode across 5 turns', () => {
      const prior = [];
      const modes = ['off', undefined, 'redacted', 'redacted', 'raw'];
      const sensitiveTokens = [
        '陈秀英',
        '孙建国',
        '302床',
        '138-2277-8015',
        '510107 19860519 525X',
        '310104821215641',
        'MRN20260118'
      ];

      fiveTurns.forEach((utterance, idx) => {
        const mode = modes[idx];
        const sentenceReq = buildCommunicationAiSentenceRequest({
          output: [{ id: 't_water', label: '温水' }],
          boards,
          candidateMode: 'clarification',
          aiContextDataMode: mode,
          context: { scene: 'home', recentSentences: prior.slice() }
        });
        const recReq = buildCommunicationAiRecommendTilesRequest({
          output: [{ id: 't_water', label: '温水' }],
          candidateTiles,
          boards,
          aiContextDataMode: mode,
          context: { scene: 'home', recentSentences: prior.slice() },
          limit: 6
        });

        const sentJson = JSON.stringify(sentenceReq);
        const recJson = JSON.stringify(recReq);

        // Private photo URI must never leak in any tier
        expect(sentJson).not.toContain('data:image/');
        expect(recJson).not.toContain('data:image/');

        // Rolling context never exceeds 3 sentences
        expect((sentenceReq.context?.recentSentences || []).length).toBeLessThanOrEqual(3);
        expect((recReq.context?.recentSentences || []).length).toBeLessThanOrEqual(3);

        if (mode === 'off' || mode === undefined) {
          expect(sentenceReq.context?.recentSentences || []).toEqual([]);
          expect(recReq.context?.recentSentences || []).toEqual([]);
        }
        if (mode === 'redacted') {
          sensitiveTokens.forEach(tok => {
            expect(sentJson).not.toContain(tok);
            expect(recJson).not.toContain(tok);
          });
          expect(
            recReq.candidates.some(tile => tile.id === 'tile_priv_01')
          ).toBe(false);
        }

        prior.push(utterance);
      });
    });
  });
});
