// Pair synthetic cards with the same source offsets required by ReceiverDisplay.
export function receiverDisplayFixture(parts) {
  let offset = 0;
  const items = parts.map(part =>
    typeof part === 'string' ? { label: part, textOnly: true } : part
  );
  const sequence = items.map(({ label }, preparedOutputIndex) => {
    const start = offset;
    offset += Array.from(label).length;
    return {
      originalToken: label,
      preparedOutputIndex,
      sourceSpan: { start, end: offset, offsetUnit: 'unicode-code-point' }
    };
  });
  return { items, sequence };
}
