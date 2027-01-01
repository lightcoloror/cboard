import JSZip from 'jszip';
import mime from 'mime-types';

export async function readFile(file: File): Promise<ParsedZip> {
  const zip = await JSZip.loadAsync(file);
  return parseZip(zip);
}

interface ParsedZip {
  data: { id: string; data: { id: string; kw: string[] } }[];
  symbols: { id: string; type: string; data: ArrayBuffer }[];
}

async function parseZip(zip: JSZip): Promise<ParsedZip> {
  const parsedZip: ParsedZip = { data: [], symbols: [] };

  for (const file of Object.values(zip.files)) {
    if (file.dir) continue;
    const id = file.name.match(/[^\\/]+?(?=\.\w+$)/)?.[0] || '';
    const type = mime.lookup(file.name);
    if (!type) continue;

    if (id && type.startsWith('image/')) {
      const data = await file.async('arraybuffer');
      parsedZip.symbols.push({ id, type, data });
    } else if (type === 'application/json') {
      const data = JSON.parse(await file.async('text')).map(
        (item: { id: string; kw: string[] }) => ({
          ...item,
          kw: item.kw.map(kw => kw ? kw.trim().toLowerCase() : ''),
        })
      );
      parsedZip.data.push({ id, data });
    }
  }

  return parsedZip;
}
