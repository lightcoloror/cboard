import boards from '../../api/boards.json';
import core from '../../api/corePicSeePal.json';
import zh from '../../translations/zh-CN.communication';
import { matchTextToCommunicationTiles, createCommunicationOutputFromMatches } from './symbolMatching';
import { buildPartnerExpressionChoices } from './phraseSuggestions';
import { evaluateClarificationHighlightSignal } from './expressionPipeline';
import { getClarificationSupplementTiles } from './clarificationFollowups';
import { buildReceiverLoopState, buildReceiverOutputPreview } from './receiverPipeline';
import { preservesMedicationScope } from './medicationScope';

const stock = [...boards.advanced, ...core];
const intl = { messages: zh, formatMessage: ({ id }) => zh[id] || id };
function read(text) {
  const { matches } = matchTextToCommunicationTiles(text, stock, { intl });
  expect(matches.map(m => m.token).join('')).toBe(text);
  const output = createCommunicationOutputFromMatches(matches);
  const { candidates, localSentence } = buildPartnerExpressionChoices(output, () => null);
  const { shouldHighlight } = evaluateClarificationHighlightSignal(output, candidates);
  const images = output.filter(m => m.image).map(m => m.image.split('/').pop());
  return { images, localSentence, shouldHighlight, output };
}

// All 22 previous zero scores plus caregiver regressions and remaining vocabulary.
test.each([
  ['P008', '纸巾掉了吗？', ['drop-item.webp']],
  ['P014', '要不要坐起来？', ['sit-up.webp']],
  ['P063', '请给我选项', ['options-menu']],
  ['P068', '要不要给家里人发消息？', ['send-message']],
  ['P081', '不对', ['not-right']],
  ['P123', '不要把洗发水当成洗头', ['same']],
  ['P132', '明晚', ['tomorrow-night']],
  ['P142', '请带蓝色保温杯', ['bring_,_to', 'thermos']],
  ['P143', '妈妈我肚子饿了', ['change-state']],
  ['P147', '我发烧了咳嗽', ['fever', 'cough.webp', 'change-state']],
  ['P151', '医生要给你检查。', ['medical-check']],
  ['P160', '枕头高一点吗？', ['pillow', 'little.svg']],
  ['P179', '茶杯掉了吗？', ['drop-item.webp']],
  ['P200', '洗发水不能代表洗头', ['same']],
  ['P211', '我说不出话', ['cant-speak']],
  ['P224', '你是想出去吗？', ['exit-out']],
  ['P234', '别，你给我水', ['clause-pause']],
  ['P264', '等一下吃药', ['later-clock']],
  ['P287', '你找不到杯子吗？', ['search-missing']],
  ['P309', '妈妈来了', ['change-state']],
  ['P310', '帮我吸痰', ['clinic-suction']],
  ['P333', '要不要再吃一点？', ['more', 'little.svg']],
  ['P201', '我不同意', ['not-right']],
  ['P229', '请指给我看', ['6612.png']],
  ['P232', '我想喝水，也想吃面包', ['also-plus']],
  ['P026', '你头晕吗？', ['dizzy']],
  ['P052', '这里有点疼，请叫医生。', ['little.svg']],
  ['P065', '不想吃包子，还是把包子递给你？', ['baozi']],
  ['P080', '你不想吃馒头吗？', ['mantou']],
  ['P098', '我想用助行器', ['walking_frame']],
  ['P136', '不要把指甲油当成油', ['nail_polish', 'cooking_oil']],
  ['P157', '豆浆洒了，还是不想喝豆浆？', ['soy-milk']],
  ['P217', '请找眼镜盒，不是眼镜', ['glasses-case']],
  ['P285', '我想吃饭', ['38057.png']],
  ['P294', '你想饮水定茶？', ['choice']],
  ['P338', '今天要复查。', ['medical-check']],
  ['P346', '痛是一点点还是很痛？', ['little.svg', 'pain-scale-4-severe']],
  ['P214', '我很开心', ['degree']],
  ['P050', '想要苹果', ['want', 'apple']],
  ['P061', '想水', ['want', 'water']],
  ['time', '稍等', ['later-clock']]
])('%s preserves the words and shows the intended picture', (_, text, expected) => {
  const { images, localSentence } = read(text);
  expect(images).toEqual(expect.arrayContaining(expected.map(name => name.includes('.') ? name : name + '.svg')));
  expect(localSentence.replace(/。$/, '')).toBe(text.replace(/。$/, ''));
  expect(images).not.toContain('small-amount.svg');
  expect(images).not.toContain('repeat-action.svg');
});

test.each([
  ['P031', '不想吃水果，还是把水果递给你？'],
  ['P033', '不想吃苹果，还是把苹果递给你？'],
  ['P128', '不想吃肉，还是把肉递给你？'],
  ['P154', '不想吃葡萄，还是把葡萄递给你？'],
  ['P169', '不想吃橙子，还是把橙子递给你？'],
  ['P209', '不想吃面条，还是把面条递给你？'],
  ['P210', '你不想喝水还是喝茶？'],
  ['P236', '不想吃蔬菜，还是把蔬菜递给你？'],
  ['P243', '不想吃饼干，还是把饼干递给你？'],
  ['P251', '不想吃香蕉，还是把香蕉递给你？'],
  ['P258', '不想吃饭，还是把米饭递给你？'],
  ['P284', '不想吃鸡蛋，还是把鸡蛋递给你？'],
  ['P343', '不想吃鱼，还是把鱼递给你？'],
  ['P350', '不想吃面包，还是把面包递给你？'],
  ['P123', '不要把洗发水当成洗头'],
  ['P136', '不要把指甲油当成油'],
  ['P200', '洗发水不能代表洗头'],
  ['P213', '不是这个，对吗？'],
  ['P234', '别，你给我水'],
  ['Cantonese', '唔想饮水定茶？'],
  ['or', '不要水或者茶？'],
  ['events', '杯子掉了，还是找不到杯子？']
])('%s prompts clarification without repeating transfer', (_, text) => {
  const { shouldHighlight, images } = read(text);
  expect(shouldHighlight).toBe(true);
  if (text.includes('递给')) expect(images.filter(i => i === 'give_,_to.svg')).toHaveLength(1);
});

test.each(['不疼', '我不要牛奶', '不要打针', '不要不要打针', '我很开心'])('no added prompt for %s', text => {
  expect(read(text).shouldHighlight).toBe(false);
});

test.each(['别，你给我水', '不要,你给我水', '别\n你给我水', '停、你给我水'])('visible clause boundary for %s', text => {
  const { images, shouldHighlight } = read(text);
  expect(images.slice(1, 3)).toEqual(['clause-pause.svg', 'you.png']);
  expect(shouldHighlight).toBe(true);
});

test('scope, grammar and repairs preserve polarity', () => {
  expect(read('你别给我水').images).not.toContain('clause-pause.svg');
  expect(read('热水，热水，不，要冷水').images).toContain('clause-pause.svg');
  expect(preservesMedicationScope('别\n吃药', '别吃药')).toBe(false);
  expect(read('有危险，先停下来。').images.filter(i => i === 'warning.svg')).toHaveLength(1);
  expect(read('请停一下').images).not.toContain('wait_,_to.svg');
  expect(read('我不同意').images).toEqual(['6632.png', 'not-right.svg']);
  expect(read('不是这个，对吗？').images).not.toContain('correct.svg');
  expect(read('热水，唔係，要冷水').images).toContain('clause-pause.svg');
  expect(read('系唔系去厕所').images).toEqual(['question.svg', 'go_,_to.svg', 'toilet.svg']);
});

test.each(['对不对？', '这个对不对？'])('keeps %s as one confirmation question', text => {
  const { output, images } = read(text);
  expect(output).toContainEqual(expect.objectContaining({
    label: '对不对', image: '/symbols/tuyujia/question.svg'
  }));
  expect(images).not.toContain('not-right.svg');
});

test.each([
  '今天累，停，给我水',
  '我想喝水，别，给我茶',
  '我想喝水,不要、给我茶',
  '我想喝水\n等等\n给我茶',
  '我想喝水，唔好，给我茶'
])('recognizes a stop clause after an earlier separator in %s', text => {
  const { images, shouldHighlight } = read(text);
  expect(images).toContain('clause-pause.svg');
  expect(shouldHighlight).toBe(true);
});

test('keeps embedded negation scoped to its own clause', () => {
  const { images } = read('我想喝水，你别给我茶');
  expect(images).not.toContain('clause-pause.svg');
});

test('separate fall and search followups do not repeat the object', () => {
  const cards = getClarificationSupplementTiles(read('杯子').output, stock, intl);
  const picture = word => cards.find(card => card.label === word).pictures[0].image;
  expect(picture('掉了')).toMatch(/drop-item\.webp$/);
  expect(picture('找不到')).toMatch(/search-missing\.svg$/);
});

test('receiver preview retains the pause and reads grammatical words without extra symbols', () => {
  const preview = text => buildReceiverOutputPreview(buildReceiverLoopState(text, stock, { intl }).reviewItems);
  expect(preview('别，你给我水')[1].image).toBe('/symbols/tuyujia/clause-pause.svg');
  expect(preview('有危险')[0]).toEqual(expect.objectContaining({ label: '有', structural: true, textOnly: true }));
  expect(preview('我想喝水，也想吃面包').find(item => item.label === '也').id).toBe('pi-core-also');
});
