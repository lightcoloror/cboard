import {
  CLAUSE_IR_VERSION,
  getClauseVisualFingerprint,
  parseLocalClauseIr,
  shouldRenderSpatialGrammar,
  validateClauseIr
} from './clauseIr';

describe('clauseIr frontend shared contract', () => {
  test('handles scoped negation + temporal succession in 「现在别吃药，饭后再吃」', () => {
    const src = '现在别吃药，饭后再吃';
    const ir = parseLocalClauseIr(src);
    expect(ir.version).toBe(CLAUSE_IR_VERSION);
    expect(ir.clauses).toHaveLength(2);
    expect(ir.clauses[0].polarity).toBe('negated');
    expect(ir.clauses[1].polarity).toBe('affirmed');
    expect(ir.clauses[1].action.lemma).toBe('吃药');
    expect(validateClauseIr(src, ir)).toEqual({ ok: true, errors: [] });
    expect(shouldRenderSpatialGrammar(ir)).toBe(true);
  });

  test('conserves 空腹 and directional handover distinction', () => {
    const fastIr = parseLocalClauseIr('明天早上空腹抽血');
    expect(fastIr.clauses[0].modifiers).toContain('空腹');
    expect(validateClauseIr('明天早上空腹抽血', fastIr).ok).toBe(true);

    const a = parseLocalClauseIr('我想喝水。');
    const b = parseLocalClauseIr('请把水递给我。');
    expect(getClauseVisualFingerprint(a)).not.toBe(
      getClauseVisualFingerprint(b)
    );
    expect(b.clauses[0].agent.localRef).toBe('CAREGIVER');
    expect(b.clauses[0].recipient.localRef).toBe('SELF');
  });

  test.each(['现在别吃药但饭后可以吃', '现在别吃药但是饭后可以吃'])(
    'splits contrast-negation without punctuation in %s',
    src => {
      const ir = parseLocalClauseIr(src);
      expect(ir.clauses).toHaveLength(2);
      expect(ir.clauses[0].text).toBe('现在别吃药');
      expect(ir.clauses[0].polarity).toBe('negated');
      expect(ir.clauses[0].temporal.text).toBe('现在');
      expect(ir.clauses[0].action.lemma).toBe('吃药');

      expect(ir.clauses[1].polarity).toBe('affirmed');
      expect(ir.clauses[1].temporal.text).toBe('饭后');
      expect(ir.clauses[1].modifiers).toContain('饭后');
      expect(ir.clauses[1].action.lemma).toBe('吃药');
      expect(ir.clauses[1].action.inheritedFrom).toBe('c1.action');

      expect(validateClauseIr(src, ir)).toEqual({ ok: true, errors: [] });
    }
  );

  test('splits 「不要热水但要冷水」 without inheriting object modifier 热水', () => {
    const src = '不要热水但要冷水';
    const ir = parseLocalClauseIr(src);
    expect(ir.clauses).toHaveLength(2);
    expect(ir.clauses[0].polarity).toBe('negated');
    expect(ir.clauses[0].modifiers).toContain('热水');
    expect(ir.clauses[1].polarity).toBe('affirmed');
    expect(ir.clauses[1].modifiers).toContain('冷水');
    expect(ir.clauses[1].modifiers).not.toContain('热水');
    expect(validateClauseIr(src, ir)).toEqual({ ok: true, errors: [] });
  });
});
