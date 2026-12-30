const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Reuse the installed CBoard API's writer, SQLite binding and unmodified
// import pipeline. No endpoint, upload, global module resolution or fallback.
module.exports = function touchChat(fromApi) {
  const { TouchChatProcessor } = fromApi('@willwade/aac-processors/touchchat');
  const { convertCommunicationAacFile } = fromApi(
    './api/helpers/communicationAacImport'
  );
  const Zip = fromApi('adm-zip');
  const Database = fromApi('better-sqlite3');
  const sharp = fromApi('sharp');
  const processor = new TouchChatProcessor({ preserveAllButtons: true });

  async function writeVocabulary(board) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't07-vocab-'));
    const file = path.join(dir, 'board.ce');
    try {
      const buttons = board.tiles.map(t => ({
        id: t.id,
        label: t.label,
        message: t.vocalization,
        image: t.image
      }));
      const page = { id: board.id, name: board.name, buttons, grid: [buttons] };
      await processor.saveFromTree(
        { rootId: page.id, pages: { [page.id]: page } },
        file
      );
      return fs.readFileSync(file);
    } finally {
      if (fs.existsSync(file)) fs.unlinkSync(file);
      fs.rmdirSync(dir);
    }
  }

  function archive(vocabulary, images) {
    const zip = new Zip();
    zip.addFile('vocab.c4v', vocabulary);
    zip.addFile('Images.c4s', images);
    zip.getEntries().forEach(entry => {
      entry.header.time = new Date(2026, 0, 1, 0, 0, 0);
    });
    return zip.toBuffer();
  }

  async function addPictures(artifact, board) {
    const source = new Zip(artifact);
    if (source.getEntry('Images.c4s'))
      throw Error('Refusing to replace an existing image database');
    const db = new Database(source.readFile('vocab.c4v'));
    let images;
    try {
      images = new Database(':memory:');
      db.exec(
        'CREATE TABLE symbol_links(id INTEGER PRIMARY KEY, rid TEXT NOT NULL UNIQUE)'
      );
      images.exec(
        'CREATE TABLE symbols(id INTEGER PRIMARY KEY, rid TEXT NOT NULL UNIQUE, ' +
          'compressed INTEGER, type INTEGER, width INTEGER, height INTEGER, data BLOB)'
      );
      const link = db.prepare(
        'UPDATE buttons SET symbol_link_id=? WHERE id=? AND symbol_link_id IS NULL'
      );
      const symbol = db.prepare('INSERT INTO symbol_links VALUES (?,?)');
      const insert = images.prepare(
        'INSERT INTO symbols VALUES (?,?,0,1,?,?,?)'
      );
      for (const tile of board.tiles) {
        if (!tile.image) continue;
        const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(
          tile.image
        );
        if (!match) throw Error('Expected embedded PNG or JPEG');
        const data = Buffer.from(match[2], 'base64');
        const { width, height, format } = await sharp(data).metadata();
        if (format !== match[1]) throw Error('Mismatched image type');
        const id = Number(tile.id);
        if (
          !Number.isSafeInteger(id) ||
          id <= 0 ||
          String(id) !== tile.id ||
          link.run(1000 + id, id).changes !== 1
        )
          throw Error('Missing or ambiguous TouchChat key');
        const rid = 'custom-' + id;
        symbol.run(1000 + id, rid);
        insert.run(2000 + id, rid, width, height, data);
      }
      return archive(db.serialize(), images.serialize());
    } finally {
      if (images) images.close();
      db.close();
    }
  }

  function decode(buffer) {
    return convertCommunicationAacFile({
      buffer,
      format: 'touchchat',
      fileName: 'synthetic.ce',
      locale: 'zh-CN'
    });
  }

  function damage(file, change) {
    const zip = new Zip(file);
    const images = new Database(zip.readFile('Images.c4s'));
    try {
      for (const { rid, data } of images
        .prepare('SELECT rid,data FROM symbols')
        .all()) {
        const result = change(rid.slice('custom-'.length), data);
        if (!result) images.prepare('DELETE FROM symbols WHERE rid=?').run(rid);
        else if (!result.equals(data))
          images
            .prepare('UPDATE symbols SET data=? WHERE rid=?')
            .run(result, rid);
      }
      return archive(zip.readFile('vocab.c4v'), images.serialize());
    } finally {
      images.close();
    }
  }
  return { writeVocabulary, addPictures, decode, damage };
};
