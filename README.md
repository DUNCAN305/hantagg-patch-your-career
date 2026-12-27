# 한타지지 Patch Your Career — 이스포츠 현직자 1:1 진로·취업 컨설팅

한타지지(Hanta.gg)의 1:1 이스포츠 현직자 진로·취업 컨설팅 **Patch Your Career** 공식 신청 웹사이트 및 운영자 관리 센터입니다.

- **신청 웹사이트**: `index.html`
- **운영자 관리 센터**: `admin.html` (운영자 비밀번호 인증 필요)
- **로컬 실행**: `python server.py` 실행 후 `http://127.0.0.1:8765` 접속
- **실서비스 연동 (GitHub Pages + Google Workspace)**:
  1. `gas/Code.gs`를 한타지지 컨설팅 구글 시트의 Apps Script에 붙여넣고 웹 앱으로 배포
  2. 발급된 웹 앱 URL을 `config.js`의 `API_BASE`에 입력하고 커밋하면 Google Sheets 자동 기록, Google Drive 이력서/포트폴리오 저장, Gmail 자동 입금·일정 안내가 활성화됩니다.
