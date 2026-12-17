/* An image can have multiple senses. Keep source evidence separate from the
 * display/utterance and never use candidate metadata as a matching approval. */
const clean = v => typeof v === 'string' ? v.trim() : '';
function list(value) {
  return [...new Set((Array.isArray(value) ? value : [value]).map(clean).filter(Boolean))];
}

export function createSemanticRecord({
  zh, en, category, zhSynonyms, enSynonyms, relatedTerms, excludeTokens,
  visualDescription, blindTest, source, visualReview
}) {
  const labels = { zh: clean(zh), en: clean(en) };
  const missing = [];
  if (!labels.zh) missing.push('zh');
  if (!labels.en) missing.push('en');
  if (!clean(category)) missing.push('category');
  if (!clean(visualDescription)) missing.push('visualDescription');
  if (!source?.provider || !source?.originalId || !source?.license) missing.push('source');
  return {
    version: 1, labels, category: clean(category),
    synonyms: {
      zh: list(zhSynonyms).filter(v => v !== labels.zh),
      en: list(enSynonyms).filter(v => v !== labels.en)
    },
    relatedTerms: list(relatedTerms), excludeTokens: list(excludeTokens),
    visualDescription: clean(visualDescription),
    source: source || null,
    review: {
      visual: ['clear', 'ambiguous', 'uncertain'].includes(visualReview)
        ? visualReview : 'unchecked',
      blindTest: blindTest || null,
      missing
    }
  };
}

export function runtimeSemanticRecord(value, source, label, semantics) {
  const previous = value.semanticRecord;
  const same = previous?.source?.provider === source.provider &&
    previous?.source?.originalId === source.originalId;
  const byLanguage = language => {
    const fromSource = clean(semantics?.sourceLanguage).split('-')[0] === language
      ? semantics.sourceLabels : [];
    const labels = value.labels || {};
    const values = [...list(labels[language]),
      ...list(labels[language === 'zh' ? 'zh-CN' : 'en-US']),
      ...list(fromSource)];
    if (same) values.push(previous.labels?.[language], ...list(previous.synonyms?.[language]));
    if (language === 'zh' && /[\u3400-\u9fff]/.test(label)) values.push(label);
    return list(values);
  };
  const [zh, ...zhSynonyms] = byLanguage('zh');
  const [en, ...enSynonyms] = byLanguage('en');
  return createSemanticRecord({
    zh, en, zhSynonyms, enSynonyms, source,
    category: semantics?.sourceCategories?.[0] || (same && previous.category),
    relatedTerms: same ? previous.relatedTerms : [],
    excludeTokens: same ? previous.excludeTokens : [],
    visualDescription: same ? previous.visualDescription : '',
    visualReview: value.visualReview
  });
}
