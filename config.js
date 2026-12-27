/* ==========================================================================
   Hanta.gg Patch Your Career — Deployment Configuration
   - 로컬 실행 (server.py): API_BASE를 "" 로 두면 자동으로 로컬 API(/api/...) 사용
   - GitHub Pages + Google Apps Script 운영:
     배포된 웹 앱 URL("https://script.google.com/macros/s/.../exec")을 API_BASE에 입력
   ========================================================================== */

window.HANTAGG_PYC_CONFIG = {
  // Google Apps Script Web App URL (실연동 완료)
  API_BASE: "https://script.google.com/macros/s/AKfycbyvauB7iQj6-Zvqbalw4DR6YmXu4ap2RsBJxLhcqmZuMl5e0MWJgepndAFZah8XHX0T/exec",
  // 배포된 GitHub Pages URL (이메일·알림 링크 표시용)
  SITE_URL: "https://duncan305.github.io/hantagg-patch-your-career",
  // 기본 무통장 입금 계좌 표시용 (서버/시트 설정이 우선 적용됨)
  DEFAULT_BANK: {
    bankName: "카카오뱅크",
    bankAccount: "3333-31-5173303",
    bankHolder: "안의찬(한타지지)"
  },
  // 한타지지 공식 링크
  CAFE_URL: "https://cafe.naver.com/hantagg",
  CONTACT_EMAIL: "hantaggesports@gmail.com"
};
