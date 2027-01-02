// Keep private labels out of HTML strings. Only embedded or local images may load.
async function localPicture(src) {
  if (/^(data:image\/|blob:)/i.test(src)) return src;
  const url = new URL(src, window.location.href);
  if (url.origin === window.location.origin && /^https?:$/.test(url.protocol)) return url.href;
  const cached = await window.caches?.match(url.href);
  if (!cached) throw new Error('图片未缓存');
  return URL.createObjectURL(await cached.blob());
}

export async function pdfExportAdapter(boards, labelFontSize, intl, picsee = false, { emergencySheet = false, qrImage, sheetVersion = 1, sheetDate = '' } = {}) {
  if (!boards?.length) throw new Error('没有可打印的图板');
  const frame = document.createElement('iframe');
  frame.title = '图板打印预览';
  frame.style.cssText = 'position:fixed;left:-200vw;top:0;width:100vw;height:100vh;border:0';
  document.body.appendChild(frame);
  const urls = [];
  const cleanup = () => {
    frame.remove();
    urls.splice(0).forEach(url => URL.revokeObjectURL(url));
  };
  try {
    const doc = frame.contentDocument;
    doc.documentElement.lang = 'zh-CN';
    doc.title = boards[0].name || '图语家';
    const style = doc.createElement('style');
    style.textContent = `
      @page { size: A4 ${picsee ? 'portrait' : 'landscape'}; margin: 10mm }
      body { font: ${Number(labelFontSize) || 12}pt system-ui, "Microsoft YaHei", sans-serif; margin:0 }
      section + section { break-before: page }
      h1 { font-size: 16pt; margin: 0 0 4mm }
      table { width:100%; table-layout:fixed; border-collapse:collapse }
      tr { break-inside:avoid }
      td { border:1px solid #444; padding:1mm; text-align:center; overflow-wrap:anywhere; position:relative; vertical-align:middle }
      img { display:block; width:100%; height:24mm; object-fit:contain }
      .emergency-slot-num { position:absolute; top:1.5mm; left:2mm; font-size:10pt; font-weight:700; color:#444; line-height:1 }
      .emergency-help-image { box-sizing:border-box; padding:2mm }
      footer { display:flex; align-items:center; margin-top:4mm; justify-content:space-between; gap:4mm }
      footer img { width:29mm; height:29mm }
      .emergency-meta { margin:1.5mm 0 0; color:#444; font-size:10pt }
      .emergency-disclaimer { margin:4mm 0 0; color:#111; font-size:12pt; font-weight:600 }
    `;
    doc.head.appendChild(style);
    for (const board of boards) {
      const section = doc.body.appendChild(doc.createElement('section'));
      section.appendChild(doc.createElement('h1')).textContent = board.name ||
        (board.nameKey && intl.formatMessage({ id: board.nameKey })) || '图语家';
      const table = section.appendChild(doc.createElement('table'));
      const tiles = board.tiles.filter(Boolean).slice(0, emergencySheet ? 9 : undefined);
      const lookup = new Map(tiles.map(tile => [tile.id, tile]));
      const columns = emergencySheet ? 3 : picsee ? 4 : 6;
      const rows = board.isFixed && board.grid?.order?.length
        ? board.grid.order.map(row => row.map(id => lookup.get(id)))
        : Array.from({ length: Math.ceil(tiles.length / columns) }, (_, i) =>
            Array.from({ length: columns }, (_, j) => tiles[i * columns + j]));
      for (const items of rows) {
        const row = table.insertRow();
        await Promise.all(items.map(async tile => {
          const cell = row.insertCell();
          if (!tile) return;
          cell.textContent = tile.label || (tile.labelKey && intl.formatMessage({ id: tile.labelKey })) || '';
          if (tile.image) {
            const img = doc.createElement('img');
            if (emergencySheet && tile.id === 'help') img.className = 'emergency-help-image';
            cell.prepend(img);
            img.src = await localPicture(tile.image);
            if (img.src.startsWith('blob:') && img.src !== tile.image) urls.push(img.src);
            await img.decode();
          }
          if (emergencySheet && Number.isInteger(tile.slotNumber)) {
            const badge = doc.createElement('span');
            badge.className = 'emergency-slot-num';
            badge.textContent = String(tile.slotNumber);
            cell.prepend(badge);
          }
        }));
      }
    }
    if (emergencySheet) {
      const footer = doc.body.appendChild(doc.createElement('footer'));
      const footerText = footer.appendChild(doc.createElement('div'));
      footerText.appendChild(doc.createElement('p')).textContent = '请指给我看。可以说不，也可以让我停下来。';
      const versionLine = footerText.appendChild(doc.createElement('p'));
      versionLine.className = 'emergency-meta';
      const safeVersion = Number.isInteger(sheetVersion) && sheetVersion >= 1 ? sheetVersion : 1;
      const safeDate = String(sheetDate || '').trim() || '未记录';
      versionLine.textContent = `版本 v${safeVersion} · 核对日期：${safeDate}（更改第 9 格后请重印替换旧纸）`;
      if (qrImage) {
        const link = footer.appendChild(doc.createElement('div'));
        const image = link.appendChild(doc.createElement('img'));
        image.alt = '回图语家首页';
        image.src = qrImage;
        await image.decode();
        link.appendChild(doc.createElement('span')).textContent = image.alt;
      }
      const disclaimer = doc.body.appendChild(doc.createElement('p'));
      disclaimer.className = 'emergency-disclaimer';
      disclaimer.textContent = '本工具仅作辅助沟通，不替代医疗诊断或急救，危急请立即拨打 120';
    }
    const target = frame.contentWindow;
    target.addEventListener('afterprint', cleanup, { once: true });
    target.print();
    if (frame.isConnected) window.setTimeout(cleanup, 300000);
  } catch (error) {
    cleanup();
    throw error;
  }
}
