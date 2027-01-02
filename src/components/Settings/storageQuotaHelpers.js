export const STORAGE_HIGH_USAGE_THRESHOLD = 0.75;

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

export function formatStorageBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes === 0) return '0 B';
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  if (unitIndex === 0) {
    return `${Math.round(value)} B`;
  }
  const precision = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${Number(value.toFixed(precision))} ${UNITS[unitIndex]}`;
}

export function summarizeStorageQuota(estimate) {
  if (
    !estimate ||
    !Number.isFinite(estimate.usage) ||
    estimate.usage < 0 ||
    !Number.isFinite(estimate.quota) ||
    estimate.quota <= 0
  ) {
    return {
      supported: false,
      usage: 0,
      quota: 0,
      usageText: '',
      quotaText: '',
      usedRatio: 0,
      percent: 0,
      clampedPercent: 0,
      isHighUsage: false
    };
  }

  const usedRatio = Number.isFinite(estimate.usedRatio)
    ? estimate.usedRatio
    : estimate.usage / estimate.quota;
  const rawPercent = usedRatio * 100;
  const percent =
    rawPercent > 0 && rawPercent < 1
      ? Number(rawPercent.toFixed(1))
      : Math.round(rawPercent);
  const clampedPercent = Math.min(100, Math.max(0, Math.round(rawPercent)));

  return {
    supported: true,
    usage: estimate.usage,
    quota: estimate.quota,
    usageText: formatStorageBytes(estimate.usage),
    quotaText: formatStorageBytes(estimate.quota),
    usedRatio,
    percent,
    clampedPercent,
    isHighUsage: usedRatio > STORAGE_HIGH_USAGE_THRESHOLD
  };
}
