const AUDIO_IMPORT_MAX_BYTES = 5 * 1024 * 1024;

export const AUDIO_IMPORT_ACCEPT = '.mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a';

const audioTypes = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4'
};

export async function readTileAudioFile(file) {
  const extension = file.name.toLowerCase().match(/\.(mp3|wav|m4a)$/)?.[1];
  if (!extension || !file.size) return { error: 'format' };
  if (file.size > AUDIO_IMPORT_MAX_BYTES) return { error: 'size' };

  const bytes = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file.slice(0, 12));
  });
  const tag = (offset, length = 4) => String.fromCharCode(...bytes.subarray(offset, offset + length));
  const matches = {
    mp3: tag(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 &&
      (bytes[1] & 0x06) === 0x02),
    wav: tag(0) === 'RIFF' && tag(8) === 'WAVE',
    m4a: tag(4) === 'ftyp' && /^(M4A |mp4[12]|isom|iso[2-9]|qt {2})$/.test(tag(8))
  };
  if (!matches[extension]) return { error: 'format' };

  // The picker may supply an empty or platform-specific MIME type.
  return { blob: file.slice(0, file.size, audioTypes[extension]) };
}
