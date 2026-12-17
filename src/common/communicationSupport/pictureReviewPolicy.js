// These are partner review cues, never a reason to change the speaker's words.
export function transferTemplate(text) {
  const clean = String(text || '').replace(/[，。！!\s]/g, '');
  const match = clean.match(/^(?:请)?(不要|别|不许)?(我给你|我递给你|你给我|你递给我|递给我|给我)(?:一杯|一瓶)?水$/);
  const inverted = clean.match(/^(?:请)?(不要|别|不许)?(我把水递给你|你把水递给我|把水递给我)$/);
  const parts = match || inverted;
  if (!parts) return null;
  const outgoing = parts[2].startsWith('我');
  return { negative: Boolean(parts[1]), outgoing,
    label: (parts[1] || '') + (outgoing ? '我给你水' : '你给我水') };
}

export function reviewCue(text) {
  const value = String(text || '');
  if (/不舒服|疼|痛|头晕|发烧|恶心|喘|出血|难受/.test(value))
    return '核对具体感受，别用某一种病代替不适。';
  if (/不要|不能|不想|不是|没有|别|拒绝|禁止|不许|不用/.test(value))
    return '核对否定，不能只画被拒绝的动作。';
  if (/递|给|送|交还|拿来|拿走|喂|爸爸|妈妈|家人|哥哥|姐姐/.test(value))
    return '核对人物和方向，确认谁给谁。';
  return '';
}

export function visualHint(status) {
  return ({ clear: '小图与词义相符，仍请核对', ambiguous: '画面可能有多种理解',
    uncertain: '看图猜词与原词不一致' })[status] || '未经小图盲测，请人工核对';
}
