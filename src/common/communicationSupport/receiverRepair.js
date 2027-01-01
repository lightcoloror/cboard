export const RECEIVER_PARTNER_GUIDANCE =
  '一次说一件事，等对方回应。指回那张图问「是这个吗？」对方也可以说不、换一张或停止。';

export function getReceiverRepairSource(record, records = []) {
  if (!record || !record.repairOfRecordId) return null;
  return records.find(source => source.id === record.repairOfRecordId &&
    source.id !== record.id && source.direction === 'receive' &&
    source.recordStatus === 'confirmed' && source.patientId === record.patientId &&
    source.workspaceId === record.workspaceId &&
    source.sessionId === (record.repairSourceSessionId || record.sessionId)) || null;
}

export function withReceiverRepair(entry, source) {
  return source && source.recordStatus === 'confirmed'
    ? { ...entry, repairOfRecordId: source.id }
    : entry;
}
