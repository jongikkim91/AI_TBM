const STOCK_CODE = '003670';

function number(value) {
  return Number(String(value || '').replace(/,/g, '').trim());
}

export default async function handler(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'GET only' });
  }

  try {
    const upstream = await fetch(`https://finance.naver.com/item/main.nhn?code=${STOCK_CODE}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 today-tbm-ai/1.0' },
    });
    if (!upstream.ok) throw new Error(`stock provider returned ${upstream.status}`);
    const html = await upstream.text();
    const price = html.match(/<p class="no_today">[\s\S]*?<span class="blind">([\d,]+)<\/span>/);
    const changeBlock = html.match(/<p class="no_exday">([\s\S]*?)<\/p>/);
    const values = changeBlock?.[1]?.match(/<span class="blind">([\d,.]+)<\/span>/g)
      ?.map((value) => value.replace(/<[^>]+>/g, '')) || [];
    if (!price || values.length < 2) throw new Error('stock data unavailable');

    const direction = changeBlock[1].includes('no_down') ? -1 : 1;
    const change = direction * number(values[0]);
    const fetchedAt = new Date().toISOString();
    return response.status(200).json({
      symbol: STOCK_CODE,
      name: '포스코퓨처엠',
      price: number(price[1]),
      change,
      changeRate: direction * number(values[1]),
      marketStatus: 'OPEN',
      fetchedAt,
      tradedAt: fetchedAt,
      updatedAt: fetchedAt,
    });
  } catch (error) {
    return response.status(503).json({ error: '주가 정보를 잠시 불러오지 못했습니다.' });
  }
}
