// NuVoice v500 ACTIVITY, single activity, custom PNG and simple speak keys.
// Record layout checked against PRD's public teaching file Corona-Dialeiste.mti
// (SHA-256 d94c83b7ddf2a17d5c86b3f7a24ce0b1b91ffc44f9f055ef5c7fa80c8b26af5b).
// Only synthetic bytes are used in the tests. No reference file is bundled.
// This is an offline interchange subset, not a full NuVoice backup writer.
const { deflateSync, inflateSync } = require('node:zlib');
const header = Buffer.from('v500 1 NUVOICE ACTIVITY\r\n');
const crlf = Buffer.from('\r\n');
const limit = 20 * 1024 * 1024;
const bytes = (...data) => Buffer.from(data);
const sum = data => data.reduce((a, b) => (a + b) & 255, 0);
const icon = id => 'C' + String(id).padStart(6, '0') + '}';

function record(tag, body) {
  return Buffer.concat([Buffer.from(tag), body, bytes(255 - sum(body)), crlf]);
}

function pack(records) {
  const plain = Buffer.concat(records);
  if (plain.length > limit) throw Error('MTI exceeds activity limit');
  const size = Buffer.alloc(4);
  size.writeUInt32LE(header.length + plain.length);
  return Buffer.concat([header, size, crlf, deflateSync(plain, { level: 1 })]);
}

function imageRecords(key, data) {
  if (!data || !data.length) return [];
  if (data.length > 32 * 65536)
    throw Error('MTI image exceeds the chunk limit');
  const name = Buffer.from(key + ' ' + key.slice(0, 7));
  const records = [record('N', Buffer.concat([bytes(name.length, 28), name]))];
  for (let p = 0, seq = 0; p < data.length; p += 32, seq++) {
    const chunk = data.subarray(p, p + 32);
    records.push(
      record(
        'n',
        Buffer.concat([bytes(chunk.length + 2, seq >> 8, seq & 255), chunk])
      )
    );
  }
  return records;
}

function encode(board) {
  const records = [];
  const ids = new Set();
  for (const tile of board.tiles) {
    const id = Number(tile.id);
    if (
      !Number.isInteger(id) ||
      id < 1 ||
      id > 256 ||
      ids.has(id) ||
      !/^[\x21-\x7e][\x20-\x7e]{0,79}$/.test(tile.label) ||
      (tile.vocalization && tile.vocalization !== tile.label)
    ) {
      throw Error('Unsupported activity key');
    }
    ids.add(id);
    const key = icon(id);
    if (tile.image) {
      const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(
        tile.image
      );
      if (!match) throw Error('Expected an embedded PNG');
      records.push(...imageRecords(key, Buffer.from(match[1], 'base64')));
    }
    const content = Buffer.concat([
      bytes(16, 0, 8),
      Buffer.from(key),
      bytes(0, 0),
      Buffer.from(tile.label + ' ')
    ]);
    records.push(
      record(
        'm',
        Buffer.concat([
          bytes(0, 5, 254, 14, 4, 0, id - 1, content.length),
          content
        ])
      )
    );
  }
  if (!ids.size) throw Error('Empty activity');
  // Activity descriptor uses a four-byte address, keys use five.
  if (!/^[\x21-\x7e][\x20-\x7e]{0,39}$/.test(board.name || ''))
    throw Error('Unsupported activity name');
  const name = Buffer.from(board.name);
  const settings = Buffer.alloc(37);
  settings[2] = settings[3] = 1;
  const description = Buffer.concat([
    bytes(0, name.length),
    name,
    bytes(8),
    Buffer.from(icon(board.tiles[0].id)),
    settings
  ]);
  const activity = record(
    'm',
    Buffer.concat([
      bytes(0, 4, 254, 72, 14, 4, description.length),
      description
    ])
  );
  records.splice(records.findIndex(row => row[0] === 109), 0, activity);
  return pack(records);
}

// CRLF can occur inside binary PNGs. Read the indicated byte count, verify
// each record and associate keys by icon reference, never by label or order.
function unpack(file) {
  const p = header.length;
  if (
    !file.subarray(0, p).equals(header) ||
    !file.subarray(p + 4, p + 6).equals(crlf) ||
    file.length > limit
  ) {
    throw Error('Not a supported MTI activity');
  }
  const plain = inflateSync(file.subarray(p + 6), { maxOutputLength: limit });
  if (file.readUInt32LE(p) !== p + plain.length)
    throw Error('Invalid MTI size');
  const images = new Map();
  const buttons = [];
  let chunks, current, activity;
  for (let i = 0; i < plain.length; ) {
    const tag = String.fromCharCode(plain[i]);
    const offset =
      tag === 'm' ? 4 + plain.readUInt16BE(i + 1) : { N: 3, n: 2 }[tag];
    if (!offset) throw Error('Unknown MTI record');
    const length = plain[i + (tag === 'm' ? offset - 1 : 1)];
    const end = i + offset + length;
    const row = plain.subarray(i, end);
    if (
      sum(plain.subarray(i + 1, end + 1)) !== 255 ||
      !plain.subarray(end + 1, end + 3).equals(crlf)
    ) {
      throw Error(
        'Broken MTI ' + tag + ' record at ' + i + ' (length ' + length + ')'
      );
    }
    if (tag === 'N') {
      if (row[2] !== 28 || length < 8) throw Error('Unsupported MTI media');
      current = row.toString('latin1', 3, 11);
      if (images.has(current)) throw Error('Ambiguous MTI icon');
      chunks = [];
      images.set(current, chunks);
    } else if (tag === 'n') {
      if (
        !chunks ||
        length < 3 ||
        length > 34 ||
        row.readUInt16BE(2) !== chunks.length
      )
        throw Error('Invalid MTI chunk');
      chunks.push(row.subarray(4));
    } else {
      chunks = null;
      if (row[3] !== 254 || (offset !== 8 && offset !== 9))
        throw Error('Not an activity');
      // Skip command buttons. Only plain speak keys carry this shape.
      if (offset === 8) {
        if (activity || length < 2 || row[9] > length - 2)
          throw Error('Invalid activity descriptor');
        activity = plain.subarray(i, end + 3);
      } else if (
        row[9] === 16 &&
        row[10] === 0 &&
        row[11] === 8 &&
        length > 13
      ) {
        buttons.push({
          id: String(row[7] + 1),
          key: row.toString('latin1', 12, 20),
          label: row.toString('latin1', 22).trim(),
          record: plain.subarray(i, end + 3)
        });
      }
    }
    i = end + 3;
  }
  if (!activity) throw Error('Missing descriptor');
  return { images, buttons, activity };
}

function decode(file) {
  const { images, buttons, activity } = unpack(file);
  const board = {
    id: 'accent-activity',
    name: activity.toString('latin1', 10, 10 + activity[9]),
    format: 'open-board-0.1',
    buttons: [],
    images: [],
    sounds: [],
    grid: { rows: 1, columns: 0, order: [[]] }
  };
  for (const [id, chunks] of images) {
    if (chunks.length)
      board.images.push({
        id,
        url: 'data:image/png;base64,' + Buffer.concat(chunks).toString('base64')
      });
  }
  for (const { id, label, key } of buttons) {
    board.buttons.push({ id, label, vocalization: label, image_id: key });
    if (board.grid.order[0][id - 1]) throw Error('Duplicate activity key');
    board.grid.order[0][id - 1] = id;
  }
  board.grid.columns = board.grid.order[0].length;
  return {
    sourceFormat: 'accent',
    documents: [{ path: 'boards/activity.obf', board }]
  };
}

// Test damage is introduced in serialized media, before the decoder runs.
function damage(file, change) {
  const { images, buttons, activity } = unpack(file);
  const records = [activity];
  for (const { id, key, record: button } of buttons) {
    const data = Buffer.concat(images.get(key) || []);
    records.push(...imageRecords(key, change(id, data)), button);
  }
  return pack(records);
}

module.exports = { encode, decode, damage };
