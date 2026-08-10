import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const seed = [
  { number: '07', location: '래들 정비구역', status: '경고', notes: '벽면 탈락 의심 / 하부 가스', lastCheck: '오늘 08:42', cameraId: 'CAM-02' },
  { number: '03', location: '대기장', status: '주의', notes: '서측 고온부', lastCheck: '오늘 07:58', cameraId: 'CAM-01' },
  { number: '01', location: '대기장', status: '정상', notes: '특이사항 없음', lastCheck: '어제 16:20', cameraId: 'CAM-03' },
  { number: '10', location: '정밀점검장', status: '보류', notes: '벽면 균열 확인 필요', lastCheck: '어제 14:12', cameraId: 'CAM-04' }
];

export async function createLadleStore({ filePath } = {}) {
  const target = filePath || path.resolve('data/ladles.json');
  await fs.mkdir(path.dirname(target), { recursive: true });
  try { await fs.access(target); } catch { await fs.writeFile(target, JSON.stringify(seed, null, 2), 'utf8'); }
  const read = async () => {
    const items = JSON.parse(await fs.readFile(target, 'utf8'));
    const defaultCameras = { '07': 'CAM-02', '03': 'CAM-01', '01': 'CAM-03', '10': 'CAM-04' };
    const defaultDecks = { '07': 'deck-1', '03': 'deck-2', '01': 'deck-3', '10': 'deck-4' };
    return items.map((item) => {
      const steelShop = item.steelShop === '3' ? '3' : '2';
      const number = String(item.number).replace(/^\d-/, '').padStart(2, '0');
      return { ...item, number, steelShop, displayNumber: `${steelShop}-${number}`, cameraId: item.cameraId || defaultCameras[item.number] || '미지정', deckId: item.deckId || defaultDecks[item.number] || 'deck-1' };
    });
  };
  const write = async (items) => fs.writeFile(target, JSON.stringify(items, null, 2), 'utf8');
  return {
    async list() { return read(); },
    async add(input) {
      const number = String(input?.number || '').trim();
      const location = String(input?.location || '').trim();
      const status = String(input?.status || '정상').trim();
      const notes = String(input?.notes || '').trim();
      const cameraId = String(input?.cameraId || '').trim().toUpperCase();
      const steelShop = input?.steelShop === '3' ? '3' : '2';
      const deckId = /^deck-[1-8]$/.test(String(input?.deckId || '')) ? String(input.deckId) : 'deck-1';
      if (!/^\d{1,3}$/.test(number) || !location) return null;
      const items = await read();
      if (items.some((item) => item.number === number && (item.steelShop === steelShop || (!item.steelShop && steelShop === '2')))) return null;
      const normalizedNumber = number.padStart(2, '0');
      const item = { id: crypto.randomUUID(), number: normalizedNumber, steelShop, displayNumber: `${steelShop}-${normalizedNumber}`, location, status, notes, cameraId: cameraId || '미지정', deckId, lastCheck: '신규 등록' };
      items.unshift(item);
      await write(items);
      return item;
    },
    async moveToDeck(numberInput, deckId, steelShopInput = '2') {
      if (!/^deck-[1-8]$/.test(String(deckId || ''))) return null;
      const number = String(numberInput || '').trim().padStart(2, '0');
      const steelShop = steelShopInput === '3' ? '3' : '2';
      const items = await read();
      const index = items.findIndex((item) => item.number === number && item.steelShop === steelShop);
      if (index < 0) return null;
      items[index] = { ...items[index], deckId, lastCheck: new Date().toISOString() };
      await write(items);
      return items[index];
    }
  };
}
