const path = require('node:path');
const fs = require('node:fs');

(async () => {
  const { createHttpServer } = await import('./backend/http-server.mjs');
  const root = __dirname;
  const dataFile = path.join(root, 'data', 'auth.json');
  const firstRun = !fs.existsSync(dataFile);
  const server = await createHttpServer({ root, dataFile });
  server.listen(8765, '127.0.0.1', () => {
    console.log('오늘의 TBM.ai server: http://127.0.0.1:8765/');
    if (firstRun) {
      console.log('첫 실행 계정: manager@demo.local / manager-demo-password (Safety Manager)');
      console.log('첫 실행 계정: worker@demo.local / worker-demo-password (작업자)');
      console.log('운영 전에는 반드시 계정 비밀번호를 변경하세요.');
    }
  });
})();
