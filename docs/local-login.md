# 오늘의 TBM.ai 로컬 로그인

고정 주소 `http://127.0.0.1:8765/`로 접속하면 Safety Manager 또는 작업자 권한으로 로그인할 수 있습니다.

## 데모 계정

- Safety Manager: `manager@demo.local` / `manager-demo-password`
- 작업자: `worker@demo.local` / `worker-demo-password`

Safety Manager는 A현장과 B현장을 선택할 수 있고, 작업자는 A현장만 선택할 수 있도록 구성되어 있습니다.

## 실행

프로젝트 폴더에서 다음 명령을 실행합니다.

```powershell
node serve-fixed.js
```

계정과 현장 정보는 `data/auth.json`에 해시 비밀번호로 저장됩니다. 실제 운영 전에는 데모 계정을 제거하고 사내 인증 또는 관리자 계정 생성 절차를 연결해야 합니다.
