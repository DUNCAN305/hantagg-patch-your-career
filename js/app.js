/**
 * 한타지지 Patch Your Career — Interactive Application & Live API Client
 * Supports:
 *  - Local Production Server (server.py -> /api/...)
 *  - GitHub Pages + Google Apps Script (config.js API_BASE -> Google Sheets + Drive + Gmail)
 *  - Offline / Static Fallback (localStorage receipt & lookup)
 */
(function () {
  "use strict";

  const DATA = window.PYC_DATA;
  const CFG = window.HANTAGG_PYC_CONFIG || {};
  const API_BASE = (CFG.API_BASE || "").trim();
  const IS_GAS_MODE = Boolean(API_BASE);
  const IS_FILE_PROTOCOL = window.location.protocol === "file:";
  const STORAGE_KEY = "hantagg_pyc_applications_v1";

  const defaultBank = CFG.DEFAULT_BANK || {
    bankName: "카카오뱅크",
    bankAccount: "3333-31-5173303",
    bankHolder: "안의찬(한타지지)"
  };

  // Global synchronized state across mentor section, pricing table, bundle cards, and form
  const state = {
    cafeGrade: "regular",
    program: "basic",
    mentorId: "smazzoman",
    bundle: "none",
    reviewDiscount: false,
    activeFilter: "all",
    attachedFile: null, // { name, size, dataBase64 }
    lastReceipt: null,
    bankInfo: { ...defaultBank }
  };

  const formatKRW = (amount) => `${Number(amount).toLocaleString("ko-KR")}원`;
  const getMentor = (id) => DATA.mentors.find((m) => m.id === id) || DATA.mentors[0];

  function computePricing() {
    const mentor = getMentor(state.mentorId);
    const regularConsult = mentor.pricing[state.program].regular;
    const actualConsult = mentor.pricing[state.program][state.cafeGrade];
    const gradeDiscount = regularConsult - actualConsult;

    const bundleObj = DATA.bundles[state.bundle] || DATA.bundles.none;
    const bundleSavings = bundleObj.regularPrice - bundleObj.bundlePrice;

    const subtotal = actualConsult + bundleObj.bundlePrice;
    const bundleDiscount = bundleObj.comboDiscount || 0;
    const totalPrice = subtotal - bundleDiscount;
    const totalSavings = gradeDiscount + bundleSavings + bundleDiscount;

    return {
      mentor,
      regularConsult,
      actualConsult,
      gradeDiscount,
      bundleObj,
      bundleSavings,
      bundleDiscount,
      totalPrice,
      totalSavings
    };
  }

  /* ========================================================================
     Backend API Client (Local server.py OR Google Apps Script)
     ======================================================================== */
  async function fetchPublicConfig() {
    if (IS_FILE_PROTOCOL) return;
    try {
      const url = IS_GAS_MODE
        ? `${API_BASE}?action=publicConfig`
        : "/api/public-config";
      const res = await fetch(url);
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.ok && data.config && data.config.bankAccount) {
        state.bankInfo = {
          bankName: data.config.bankName || defaultBank.bankName,
          bankAccount: data.config.bankAccount || defaultBank.bankAccount,
          bankHolder: data.config.bankHolder || defaultBank.bankHolder
        };
      }
    } catch {
      // Silently keep DEFAULT_BANK when running as pure static files
    }
  }

  async function submitApplicationToBackend(payload) {
    if (IS_FILE_PROTOCOL) {
      return { ok: false, offline: true };
    }
    try {
      let res;
      if (IS_GAS_MODE) {
        res = await fetch(API_BASE, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "createApplication", ...payload })
        });
      } else {
        res = await fetch("/api/applications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "서버 접수에 실패했습니다.");
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message || String(err), offline: true };
    }
  }

  async function lookupFromBackend(query) {
    if (IS_FILE_PROTOCOL) return null;
    try {
      const url = IS_GAS_MODE
        ? `${API_BASE}?action=lookup&q=${encodeURIComponent(query)}`
        : `/api/applications/lookup?q=${encodeURIComponent(query)}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      return data && data.ok ? data : null;
    } catch {
      return null;
    }
  }

  /* ========================================================================
     Render: Mentor Cards
     ======================================================================== */
  function renderMentors() {
    const grid = document.getElementById("mentorGrid");
    if (!grid) return;

    const matchedIds =
      state.activeFilter === "all"
        ? []
        : DATA.matcherMessages[state.activeFilter]?.mentorIds || [];

    grid.innerHTML = DATA.mentors
      .map((m) => {
        const isMatched = matchedIds.includes(m.id);
        const isDimmed = state.activeFilter !== "all" && !isMatched;
        const basicPrice = m.pricing.basic[state.cafeGrade];
        const premiumPrice = m.pricing.premium[state.cafeGrade];
        const isTriple = state.cafeGrade === "triple";

        return `
          <article class="mentor-card ${isMatched ? "is-matched" : ""} ${isDimmed ? "is-dimmed" : ""}" data-mentor-card="${m.id}">
            <div class="mentor-card-top">
              <div class="mentor-identity">
                <div class="mentor-avatar theme-${m.theme}" aria-hidden="true">${m.initial}</div>
                <div>
                  <div class="mentor-name-row">
                    <h3 class="mentor-name">${m.name}</h3>
                    <span class="mentor-exp-pill">${m.experience}</span>
                  </div>
                  <p class="mentor-tagline">${m.headline}</p>
                </div>
              </div>
              ${isMatched ? '<span class="mentor-match-badge">맞춤 추천</span>' : ""}
            </div>

            <div class="mentor-tags">
              ${m.tags.map((t) => `<span class="mentor-tag">${t}</span>`).join("")}
            </div>

            <p class="mentor-bio">${m.bio}</p>

            <blockquote class="mentor-quote theme-${m.theme}">
              “${m.quote}”
            </blockquote>

            <div class="mentor-rec">
              <div class="mentor-rec-title">이런 분께 추천합니다</div>
              <ul>
                ${m.recommendedFor.map((item) => `<li>${item}</li>`).join("")}
              </ul>
            </div>

            <div class="mentor-footer">
              <div class="mentor-prices">
                <div class="mentor-price-item">
                  <span>베이직 (1시간)</span>
                  <strong class="mono">
                    ${isTriple ? `<span class="price-old">${formatKRW(m.pricing.basic.regular)}</span>` : ""}
                    ${formatKRW(basicPrice)}
                  </strong>
                </div>
                <div class="mentor-price-item">
                  <span>프리미엄 (3시간)</span>
                  <strong class="mono">
                    ${isTriple ? `<span class="price-old">${formatKRW(m.pricing.premium.regular)}</span>` : ""}
                    ${formatKRW(premiumPrice)}
                  </strong>
                </div>
              </div>
              <button type="button" class="btn btn-primary btn-sm" data-pick-mentor="${m.id}">
                이 멘토로 신청 →
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  /* ========================================================================
     Render: Pricing Table & Course Ranges
     ======================================================================== */
  function renderPricingSection() {
    const basicPrefixEl = document.getElementById("basicPricePrefix");
    const premiumPrefixEl = document.getElementById("premiumPricePrefix");
    const basicRangeEl = document.getElementById("basicPriceRange");
    const premiumRangeEl = document.getElementById("premiumPriceRange");
    const tbody = document.getElementById("pricingTableBody");

    const isTriple = state.cafeGrade === "triple";

    if (basicPrefixEl) basicPrefixEl.textContent = isTriple ? "1시간 · 트리플킬 할인가" : "1시간 기준";
    if (premiumPrefixEl) premiumPrefixEl.textContent = isTriple ? "3시간 · 트리플킬 할인가" : "3시간 기준";
    if (basicRangeEl) basicRangeEl.textContent = isTriple ? "15,000원 ~ 35,000원" : "30,000원 ~ 50,000원";
    if (premiumRangeEl) premiumRangeEl.textContent = isTriple ? "35,000원 ~ 55,000원" : "50,000원 ~ 80,000원";

    if (tbody) {
      tbody.innerHTML = DATA.mentors
        .map(
          (m) => `
          <tr>
            <td>
              <div class="table-mentor-cell">
                <span class="dot ${m.dotClass}"></span>
                <span>${m.name}</span>
                <span class="mentor-exp-pill">${m.experience}</span>
              </div>
            </td>
            <td>${m.shortDomain}</td>
            <td class="price-cell">${formatKRW(m.pricing.basic.regular)}</td>
            <td class="price-cell highlight-triple">${formatKRW(m.pricing.basic.triple)}</td>
            <td class="price-cell">${formatKRW(m.pricing.premium.regular)}</td>
            <td class="price-cell highlight-triple">${formatKRW(m.pricing.premium.triple)}</td>
            <td>
              <button type="button" class="btn btn-secondary btn-sm" data-pick-mentor="${m.id}">선택</button>
            </td>
          </tr>
        `
        )
        .join("");
    }
  }

  /* ========================================================================
     Render: Form Mentor Selector Radio Cards
     ======================================================================== */
  function renderFormMentorOptions() {
    const container = document.getElementById("formMentorOptions");
    if (!container) return;

    const isTriple = state.cafeGrade === "triple";

    container.innerHTML = DATA.mentors
      .map((m) => {
        const reg = m.pricing[state.program].regular;
        const cur = m.pricing[state.program][state.cafeGrade];
        const checked = state.mentorId === m.id ? "checked" : "";

        return `
          <label class="mentor-option">
            <input type="radio" name="mentorId" value="${m.id}" ${checked} />
            <div class="mentor-option-inner">
              <div class="mentor-option-left">
                <div class="mentor-mini-avatar theme-${m.theme}">${m.initial}</div>
                <div class="mentor-option-meta">
                  <strong>${m.name} <span style="font-weight:500;color:#64748b;font-size:0.78rem;">${m.experience}</span></strong>
                  <span>${m.shortDomain}</span>
                </div>
              </div>
              <div class="mentor-option-price">
                ${isTriple ? `<small class="mono">${formatKRW(reg)}</small>` : ""}
                <strong class="mono">${formatKRW(cur)}</strong>
              </div>
            </div>
          </label>
        `;
      })
      .join("");
  }

  /* ========================================================================
     Render: Sticky Live Estimate Sidebar
     ======================================================================== */
  function renderSummarySidebar() {
    const calc = computePricing();

    const mentorBox = document.getElementById("summaryMentorBox");
    if (mentorBox) {
      mentorBox.innerHTML = `
        <div class="mentor-mini-avatar theme-${calc.mentor.theme}">${calc.mentor.initial}</div>
        <div>
          <strong>${calc.mentor.name} 멘토 (${calc.mentor.experience})</strong>
          <span>${calc.mentor.shortDomain}</span>
        </div>
      `;
    }

    const gradeEl = document.getElementById("summaryGrade");
    const courseEl = document.getElementById("summaryCourse");
    const basePriceEl = document.getElementById("summaryBasePrice");
    const gradeDiscountRow = document.getElementById("summaryGradeDiscountRow");
    const gradeDiscountEl = document.getElementById("summaryGradeDiscount");
    const bundleRow = document.getElementById("summaryBundleRow");
    const bundleNameEl = document.getElementById("summaryBundleName");
    const bundlePriceEl = document.getElementById("summaryBundlePrice");
    const bundleDiscountRow = document.getElementById("summaryBundleDiscountRow");
    const bundleDiscountEl = document.getElementById("summaryBundleDiscount");
    const reviewRow = document.getElementById("summaryReviewRow");
    const reviewNote = document.getElementById("summaryReviewNote");
    const savingsBadge = document.getElementById("summarySavingsBadge");
    const totalPriceEl = document.getElementById("summaryTotalPrice");

    if (gradeEl) gradeEl.textContent = state.cafeGrade === "triple" ? "트리플킬 등급 멤버" : "일반 카페 멤버";
    if (courseEl) courseEl.textContent = DATA.courses[state.program].label;
    if (basePriceEl) basePriceEl.textContent = formatKRW(calc.regularConsult);

    if (gradeDiscountRow && gradeDiscountEl) {
      gradeDiscountRow.hidden = calc.gradeDiscount <= 0;
      gradeDiscountEl.textContent = `-${formatKRW(calc.gradeDiscount)}`;
    }

    if (bundleRow && bundleNameEl && bundlePriceEl) {
      bundleRow.hidden = state.bundle === "none";
      bundleNameEl.textContent = calc.bundleObj.label;
      bundlePriceEl.textContent = `+${formatKRW(calc.bundleObj.bundlePrice)}`;
    }

    if (bundleDiscountRow && bundleDiscountEl) {
      bundleDiscountRow.hidden = calc.bundleDiscount <= 0;
      bundleDiscountEl.textContent = `-${formatKRW(calc.bundleDiscount)}`;
    }

    if (reviewRow && reviewNote) {
      reviewRow.hidden = !state.reviewDiscount;
      reviewNote.hidden = !state.reviewDiscount;
    }

    if (savingsBadge) {
      if (calc.totalSavings > 0) {
        savingsBadge.hidden = false;
        savingsBadge.textContent = `총 ${formatKRW(calc.totalSavings)} 절약`;
      } else {
        savingsBadge.hidden = true;
      }
    }

    if (totalPriceEl) totalPriceEl.textContent = formatKRW(calc.totalPrice);

    document.querySelectorAll("[data-bundle-card]").forEach((card) => {
      card.classList.toggle("is-selected", card.getAttribute("data-bundle-card") === state.bundle);
    });
  }

  function syncUI() {
    document.querySelectorAll("[data-grade-toggle] .seg-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-grade") === state.cafeGrade);
    });

    const gradeRadio = document.querySelector(`input[name="cafeGrade"][value="${state.cafeGrade}"]`);
    if (gradeRadio) gradeRadio.checked = true;

    const progRadio = document.querySelector(`input[name="program"][value="${state.program}"]`);
    if (progRadio) progRadio.checked = true;

    const bundleRadio = document.querySelector(`input[name="bundle"][value="${state.bundle}"]`);
    if (bundleRadio) bundleRadio.checked = true;

    const reviewCb = document.getElementById("reviewDiscountCheckbox");
    if (reviewCb) reviewCb.checked = state.reviewDiscount;

    renderMentors();
    renderPricingSection();
    renderFormMentorOptions();
    renderSummarySidebar();
  }

  /* ========================================================================
     Render: H-INDEX 6-Axis Radar SVG & FAQ
     ======================================================================== */
  function renderHIndexRadar() {
    const svg = document.getElementById("hindexRadar");
    if (!svg) return;

    const cx = 180;
    const cy = 125;
    const maxR = 72;
    const axes = DATA.hindexSample;
    const count = axes.length;

    const polar = (index, ratio) => {
      const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
      return {
        x: cx + Math.cos(angle) * maxR * ratio,
        y: cy + Math.sin(angle) * maxR * ratio
      };
    };

    const gridPolygons = [0.33, 0.66, 1]
      .map((lvl) => {
        const pts = axes.map((_, i) => {
          const p = polar(i, lvl);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        });
        return `<polygon points="${pts.join(" ")}" fill="${lvl === 1 ? "#f8f9fb" : "none"}" stroke="#e5e7eb" stroke-width="1" />`;
      })
      .join("");

    const axisLines = axes
      .map((_, i) => {
        const p = polar(i, 1);
        return `<line x1="${cx}" y1="${cy}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}" stroke="#e5e7eb" stroke-width="1" />`;
      })
      .join("");

    const dataPts = axes.map((a, i) => polar(i, a.score / 100));
    const dataPolygon = `<polygon points="${dataPts
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ")}" fill="rgba(22, 82, 240, 0.14)" stroke="#1652f0" stroke-width="2" />`;

    const dataDots = dataPts
      .map(
        (p) =>
          `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.4" fill="#1652f0" stroke="#ffffff" stroke-width="1.5" />`
      )
      .join("");

    const labels = axes
      .map((a, i) => {
        const p = polar(i, 1.24);
        const anchor = Math.abs(p.x - cx) < 10 ? "middle" : p.x > cx ? "start" : "end";
        const dy = Math.abs(p.x - cx) < 10 ? (p.y < cy ? -4 : 10) : 4;
        return `<text x="${p.x.toFixed(1)}" y="${(p.y + dy).toFixed(1)}" text-anchor="${anchor}" fill="#1f2937" font-size="11" font-weight="600" font-family="Pretendard Variable, Pretendard, sans-serif">${a.label}</text>`;
      })
      .join("");

    svg.innerHTML = `${gridPolygons}${axisLines}${dataPolygon}${dataDots}${labels}`;
  }

  function renderFaqs() {
    const container = document.getElementById("faqList");
    if (!container) return;

    container.innerHTML = DATA.faqs
      .map(
        (item, idx) => `
        <div class="faq-item ${idx === 0 ? "is-open" : ""}">
          <button type="button" class="faq-question" aria-expanded="${idx === 0 ? "true" : "false"}">
            <span>Q. ${item.q}</span>
            <span class="faq-chevron" aria-hidden="true">▾</span>
          </button>
          <div class="faq-answer" ${idx === 0 ? "" : "hidden"}>
            ${item.a}
          </div>
        </div>
      `
      )
      .join("");

    container.addEventListener("click", (e) => {
      const btn = e.target.closest(".faq-question");
      if (!btn) return;
      const item = btn.closest(".faq-item");
      const answer = item.querySelector(".faq-answer");
      const isOpen = item.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", String(isOpen));
      answer.hidden = !isOpen;
    });
  }

  /* ========================================================================
     Utilities & Storage
     ======================================================================== */
  let toastTimer = null;
  function showToast(message) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, 3200);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  async function copyText(text, successMsg = "클립보드에 복사되었습니다.") {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      showToast(successMsg);
    }
  }

  function loadApplications() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function saveApplication(record) {
    const list = loadApplications().filter((r) => r.id !== record.id);
    list.unshift(record);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {
      // Ignore storage quota errors
    }
    updateHistoryBadge();
  }

  function updateHistoryBadge() {
    const badge = document.getElementById("historyCountBadge");
    if (!badge) return;
    const count = loadApplications().length;
    badge.textContent = String(count);
    badge.hidden = count === 0;
  }

  function formatReceiptPlainText(rec) {
    const bank = rec.bankInfo || state.bankInfo;
    return [
      `[한타지지 Patch Your Career 신청 접수증]`,
      `접수 번호: ${rec.id}`,
      `접수 일시: ${rec.submittedAt}`,
      `----------------------------------------`,
      `신청 프로그램: ${rec.programLabel}`,
      `희망 멘토: ${rec.mentorName} (${rec.mentorExperience})`,
      `카페 등급: ${rec.cafeGradeLabel}`,
      `커리어 리포트 결합: ${rec.bundleLabel}`,
      `후기 작성 5,000원 할인 참여: ${rec.reviewDiscount ? "예정" : "미선택"}`,
      `예상 결제 금액: ${formatKRW(rec.totalPrice)}`,
      `입금 계좌: ${bank.bankName} ${bank.bankAccount} (${bank.bankHolder})`,
      `----------------------------------------`,
      `성명 / 성별: ${rec.name} (${rec.gender})`,
      `이메일: ${rec.email}`,
      `연락처: ${rec.phone}`,
      `한타지지 닉네임: ${rec.cafeNickname}`,
      `디스코드 아이디: ${rec.discordId || "-"}`,
      `전공 / 현재 상황: ${rec.major} / ${rec.currentStatus}`,
      `희망 분야 및 목표: ${rec.targetRole}`,
      `고민 및 어려움: ${rec.concerns}`,
      rec.extraMessage ? `추가 전달사항: ${rec.extraMessage}` : null,
      rec.portfolioFileName ? `첨부 파일: ${rec.portfolioFileName}` : null,
      rec.portfolioUrl ? `포트폴리오 링크: ${rec.portfolioUrl}` : null
    ]
      .filter(Boolean)
      .join("\n");
  }

  function openReceiptModal(rec) {
    state.lastReceipt = rec;
    const modal = document.getElementById("receiptModal");
    const idEl = document.getElementById("receiptId");
    const bodyEl = document.getElementById("receiptBody");
    const bankLineEl = document.getElementById("receiptBankLine");
    const bankHolderEl = document.getElementById("receiptBankHolder");
    const bankTipEl = document.getElementById("receiptBankTip");
    const syncStrip = document.getElementById("receiptSyncStrip");
    if (!modal || !bodyEl) return;

    const bank = rec.bankInfo || state.bankInfo;
    if (idEl) idEl.textContent = rec.id;
    bodyEl.innerHTML = `
      <div class="receipt-field">
        <span>신청자 (카페 닉네임)</span>
        <strong>${escapeHtml(rec.name)} (${escapeHtml(rec.cafeNickname)})</strong>
      </div>
      <div class="receipt-field">
        <span>희망 멘토</span>
        <strong>${escapeHtml(rec.mentorName)} (${escapeHtml(rec.mentorExperience)})</strong>
      </div>
      <div class="receipt-field">
        <span>프로그램 · 등급</span>
        <strong>${escapeHtml(rec.programLabel)} · ${escapeHtml(rec.cafeGradeLabel)}</strong>
      </div>
      <div class="receipt-field">
        <span>커리어 리포트 결합</span>
        <strong>${escapeHtml(rec.bundleLabel)}</strong>
      </div>
      <div class="receipt-field">
        <span>연락처 / 이메일</span>
        <strong>${escapeHtml(rec.phone)} / ${escapeHtml(rec.email)}</strong>
      </div>
      <div class="receipt-field">
        <span>예상 결제 금액</span>
        <strong class="mono text-blue">${formatKRW(rec.totalPrice)}${rec.reviewDiscount ? " (후기 -5,000원 별도)" : ""}</strong>
      </div>
      <div class="receipt-field full">
        <span>희망 분야 및 목표</span>
        <strong>${escapeHtml(rec.targetRole)}</strong>
      </div>
    `;

    if (bankLineEl) bankLineEl.textContent = `${bank.bankName} ${bank.bankAccount}`;
    if (bankHolderEl) bankHolderEl.textContent = `예금주: ${bank.bankHolder} · 입금액 ${formatKRW(rec.totalPrice)}`;
    if (bankTipEl) {
      bankTipEl.textContent = `입금자명은 '${rec.name}' 또는 접수번호 끝 4자리(${rec.id.slice(-4)})로 입력해 주세요.`;
    }

    if (syncStrip) {
      const pills = [];
      if (rec.syncedToServer) {
        pills.push(`<span class="sync-pill">✓ ${IS_GAS_MODE ? "구글 시트 자동 기록 완료" : "서버 실시간 접수 완료"}</span>`);
        if (rec.portfolioDriveUrl) {
          pills.push(`<span class="sync-pill">✓ 첨부 파일 안전 업로드 완료</span>`);
        }
        (rec.autoEvents || []).forEach((ev) => {
          pills.push(`<span class="sync-pill ${ev.ok ? "" : "warn"}">${ev.ok ? "✓" : "!"} ${escapeHtml(ev.channel)}</span>`);
        });
      } else {
        pills.push(`<span class="sync-pill warn">로컬 임시 저장 모드 (신청 내용 복사 후 카페/이메일로 전달 가능)</span>`);
      }
      syncStrip.innerHTML = pills.join("");
      syncStrip.hidden = false;
    }

    modal.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function renderLookupMatches(matches, sourceLabel) {
    const resultEl = document.getElementById("lookupResult");
    if (!resultEl) return;
    resultEl.hidden = false;

    if (!matches || matches.length === 0) {
      resultEl.innerHTML = `<div class="history-empty">일치하는 접수 내역을 찾지 못했습니다.<br />접수 번호(예: PYC-20261227-1234) 또는 신청 시 입력한 이메일을 다시 확인해 주세요.</div>`;
      return;
    }

    const steps = ["접수 완료", "입금·등급 확인", "멘토 일정 확정", "컨설팅 완료"];

    resultEl.innerHTML = matches
      .map((m) => {
        const meta = m.statusMeta || { label: m.status || "접수 완료", step: 2, desc: "담당자가 확인 중입니다." };
        const stepIdx = Number(meta.step || 1);
        const progressHtml = steps
          .map((label, idx) => {
            const num = idx + 1;
            const cls =
              stepIdx === 0
                ? ""
                : num < stepIdx
                ? "is-done"
                : num === stepIdx
                ? "is-current"
                : "";
            return `<div class="lookup-step ${cls}">${num}. ${label}</div>`;
          })
          .join("");

        return `
          <div class="lookup-card">
            <div class="lookup-card-top">
              <strong class="mono">${escapeHtml(m.id)} · ${escapeHtml(m.mentorName)} (${escapeHtml(m.programLabel)})</strong>
              <span class="lookup-status-pill">${escapeHtml(meta.label)}</span>
            </div>
            <div class="lookup-progress">${progressHtml}</div>
            <div class="lookup-meta">
              <div><strong>${escapeHtml(m.name)}</strong> (${escapeHtml(m.cafeNickname || "-")}) · ${escapeHtml(m.cafeGradeLabel)} · ${escapeHtml(m.bundleLabel)} · <strong class="mono text-blue">${formatKRW(m.totalPrice)}</strong></div>
              <div style="margin-top:4px;color:#475569;">${escapeHtml(meta.desc)}</div>
              ${m.scheduledAt ? `<div class="lookup-schedule-pill">확정 상담 일시: ${escapeHtml(m.scheduledAt)}</div>` : ""}
              ${
                m.latestNotice
                  ? `<div style="margin-top:8px;font-size:0.78rem;color:#64748b;">최근 안내 (${escapeHtml(m.latestNotice.sentAt)}): ${escapeHtml(m.latestNotice.stage)} — ${escapeHtml(m.latestNotice.result)}</div>`
                  : ""
              }
              <div style="margin-top:6px;font-size:0.74rem;color:#94a3b8;">조회 출처: ${escapeHtml(sourceLabel)} · 접수일시 ${escapeHtml(m.submittedAt)}</div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function openHistoryModal() {
    const modal = document.getElementById("historyModal");
    const listEl = document.getElementById("historyList");
    const clearBtn = document.getElementById("clearHistoryBtn");
    const lookupResult = document.getElementById("lookupResult");
    if (!modal || !listEl) return;

    if (lookupResult) {
      lookupResult.hidden = true;
      lookupResult.innerHTML = "";
    }

    const records = loadApplications();
    if (clearBtn) clearBtn.hidden = records.length === 0;

    if (records.length === 0) {
      listEl.innerHTML = `<div class="history-empty">이 브라우저에 저장된 신청 내역이 없습니다.<br />위 검색창에 접수번호 또는 이메일을 입력해 서버에서 바로 조회하실 수 있습니다.</div>`;
    } else {
      listEl.innerHTML = records
        .map(
          (rec) => `
          <div class="history-card">
            <div class="history-card-info">
              <strong class="mono">${escapeHtml(rec.id)} · ${escapeHtml(rec.mentorName)} (${escapeHtml(rec.programLabel)})</strong>
              <span>${escapeHtml(rec.name)} · ${escapeHtml(rec.cafeGradeLabel)} · ${escapeHtml(rec.bundleLabel)} · <b>${formatKRW(rec.totalPrice)}</b></span>
              <span>접수일시: ${escapeHtml(rec.submittedAt)}</span>
            </div>
            <div class="history-card-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-live-check="${escapeHtml(rec.id)}">실시간 상태</button>
              <button type="button" class="btn btn-secondary btn-sm" data-view-receipt="${escapeHtml(rec.id)}">접수증</button>
              <button type="button" class="btn btn-ghost btn-sm" data-copy-receipt="${escapeHtml(rec.id)}">복사</button>
            </div>
          </div>
        `
        )
        .join("");
    }

    modal.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.hidden = true;
    const anyOpen = document.querySelector(".modal-backdrop:not([hidden])");
    if (!anyOpen) document.body.style.overflow = "";
  }

  /* ========================================================================
     Form Validation & Live Submission
     ======================================================================== */
  function setFieldError(name, message) {
    const errEl = document.querySelector(`[data-error-for="${name}"]`);
    if (errEl) errEl.textContent = message || "";
    const input = document.querySelector(`[name="${name}"]`);
    if (input && input.type !== "radio" && input.type !== "checkbox") {
      input.classList.toggle("is-invalid", Boolean(message));
    }
  }

  function clearAllErrors() {
    document.querySelectorAll("[data-error-for]").forEach((el) => (el.textContent = ""));
    document.querySelectorAll(".is-invalid").forEach((el) => el.classList.remove("is-invalid"));
  }

  function validateForm(form) {
    clearAllErrors();
    let firstInvalid = null;

    const check = (name, ok, msg) => {
      if (!ok) {
        setFieldError(name, msg);
        if (!firstInvalid) firstInvalid = form.querySelector(`[name="${name}"]`);
      }
    };

    const nameVal = form.elements.name.value.trim();
    const genderVal = form.querySelector('input[name="gender"]:checked')?.value || "";
    const emailVal = form.elements.email.value.trim();
    const phoneVal = form.elements.phone.value.trim();
    const cafeNickVal = form.elements.cafeNickname.value.trim();
    const majorVal = form.elements.major.value.trim();
    const statusVal = form.elements.currentStatus.value.trim();
    const targetRoleVal = form.elements.targetRole.value.trim();
    const concernsVal = form.elements.concerns.value.trim();

    check("name", nameVal.length >= 2, "성명을 2자 이상 입력해 주세요.");
    check("gender", Boolean(genderVal), "성별을 선택해 주세요.");
    check("email", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal), "올바른 이메일 주소를 입력해 주세요.");
    check("phone", /^01[0-9]-?\d{3,4}-?\d{4}$/.test(phoneVal), "연락처를 010-1234-5678 형식으로 입력해 주세요.");
    check("cafeNickname", cafeNickVal.length >= 1, "한타지지 카페 활동 닉네임을 입력해 주세요.");
    check("major", majorVal.length >= 1, "전공(또는 비전공)을 입력해 주세요.");
    check("currentStatus", statusVal.length >= 1, "현재 상황을 입력하거나 추천 항목을 선택해 주세요.");
    check("targetRole", targetRoleVal.length >= 1, "취업 희망 분야 및 목표를 입력해 주세요.");
    check("concerns", concernsVal.length >= 10, "멘토가 사전 준비할 수 있도록 고민을 10자 이상 적어주세요.");
    check("refundAgreed", form.elements.refundAgreed.checked, "환불 규정 확인에 동의해 주세요.");
    check("privacyAgreed", form.elements.privacyAgreed.checked, "개인정보 수집·이용에 동의해 주세요.");

    if (firstInvalid) {
      firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
      if (typeof firstInvalid.focus === "function") firstInvalid.focus();
      showToast("필수 입력 항목을 확인해 주세요.");
      return false;
    }
    return true;
  }

  function setSubmitting(isBusy) {
    const sidebarBtn = document.getElementById("sidebarSubmitBtn");
    const formSubmitBtn = document.querySelector('#applicationForm button[type="submit"]');
    [sidebarBtn, formSubmitBtn].forEach((btn) => {
      if (!btn) return;
      btn.disabled = isBusy;
      if (isBusy) {
        btn.dataset.origHtml = btn.innerHTML;
        btn.textContent = "신청서 안전 접수 중...";
      } else if (btn.dataset.origHtml) {
        btn.innerHTML = btn.dataset.origHtml;
      }
    });
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!validateForm(form)) return;

    const calc = computePricing();
    const payload = {
      cafeGrade: state.cafeGrade,
      program: state.program,
      mentorId: calc.mentor.id,
      bundle: state.bundle,
      reviewDiscount: state.reviewDiscount,
      name: form.elements.name.value.trim(),
      gender: form.querySelector('input[name="gender"]:checked').value,
      email: form.elements.email.value.trim(),
      phone: form.elements.phone.value.trim(),
      cafeNickname: form.elements.cafeNickname.value.trim(),
      discordId: form.elements.discordId.value.trim(),
      major: form.elements.major.value.trim(),
      currentStatus: form.elements.currentStatus.value.trim(),
      targetRole: form.elements.targetRole.value.trim(),
      concerns: form.elements.concerns.value.trim(),
      extraMessage: form.elements.extraMessage.value.trim(),
      portfolioFileName: state.attachedFile ? state.attachedFile.name : "",
      portfolioUpload: state.attachedFile?.dataBase64
        ? { name: state.attachedFile.name, dataBase64: state.attachedFile.dataBase64 }
        : null,
      portfolioUrl: form.elements.portfolioUrl.value.trim()
    };

    setSubmitting(true);
    const result = await submitApplicationToBackend(payload);
    setSubmitting(false);

    let record;
    if (result.ok && result.data && result.data.application) {
      const app = result.data.application;
      if (result.data.bankInfo) state.bankInfo = result.data.bankInfo;
      record = {
        ...app,
        syncedToServer: true,
        bankInfo: result.data.bankInfo || state.bankInfo,
        autoEvents: result.data.autoEvents || []
      };
      showToast("신청서가 서버에 정상 접수되었습니다!");
    } else {
      // Graceful fallback for static preview before Apps Script URL is set
      const now = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      const receiptId = `PYC-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${Math.floor(1000 + Math.random() * 9000)}`;
      record = {
        id: receiptId,
        submittedAt: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`,
        statusCode: "PAYMENT_PENDING",
        status: "입금·등급 확인 대기",
        cafeGrade: state.cafeGrade,
        cafeGradeLabel: state.cafeGrade === "triple" ? "트리플킬 등급" : "일반 멤버",
        program: state.program,
        programLabel: DATA.courses[state.program].label,
        mentorId: calc.mentor.id,
        mentorName: calc.mentor.name,
        mentorExperience: calc.mentor.experience,
        bundle: state.bundle,
        bundleLabel: calc.bundleObj.label,
        reviewDiscount: state.reviewDiscount,
        totalPrice: calc.totalPrice,
        ...payload,
        portfolioUpload: undefined,
        syncedToServer: false,
        bankInfo: state.bankInfo,
        autoEvents: []
      };
      showToast("접수증이 발급되었습니다! 입금 계좌를 확인해 주세요.");
    }

    saveApplication(record);
    openReceiptModal(record);
  }

  /* ========================================================================
     Bind Interactive Events
     ======================================================================== */
  function bindEvents() {
    // Mobile nav toggle
    const mobileToggle = document.getElementById("mobileMenuToggle");
    const mobileNav = document.getElementById("mobileNav");
    if (mobileToggle && mobileNav) {
      mobileToggle.addEventListener("click", () => {
        const next = mobileNav.hidden;
        mobileNav.hidden = !next;
        mobileToggle.setAttribute("aria-expanded", String(next));
      });
      mobileNav.querySelectorAll(".mobile-nav-link").forEach((link) => {
        link.addEventListener("click", () => {
          mobileNav.hidden = true;
          mobileToggle.setAttribute("aria-expanded", "false");
        });
      });
    }

    // Grade segmented toggles
    document.querySelectorAll("[data-grade-toggle]").forEach((group) => {
      group.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-grade]");
        if (!btn) return;
        state.cafeGrade = btn.getAttribute("data-grade");
        syncUI();
      });
    });

    // Hero quick mentor pills
    document.querySelectorAll("[data-quick-mentor]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-quick-mentor");
        state.mentorId = id;
        syncUI();
        document.getElementById("mentors")?.scrollIntoView({ behavior: "smooth" });
        showToast(`${getMentor(id).name} 멘토가 신청서에 선택되었습니다.`);
      });
    });

    // Mentor Matcher filter
    const matcherChips = document.getElementById("mentorMatcherChips");
    const matcherResult = document.getElementById("matcherResult");
    if (matcherChips) {
      matcherChips.addEventListener("click", (e) => {
        const chip = e.target.closest("[data-filter]");
        if (!chip) return;
        const filter = chip.getAttribute("data-filter");
        state.activeFilter = filter;
        matcherChips.querySelectorAll(".matcher-chip").forEach((c) => c.classList.toggle("is-active", c === chip));
        if (matcherResult) {
          if (filter === "all") {
            matcherResult.hidden = true;
          } else {
            matcherResult.textContent = `추천 결과 · ${DATA.matcherMessages[filter].text}`;
            matcherResult.hidden = false;
          }
        }
        renderMentors();
      });
    }

    // Pick mentor -> scroll to #apply
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pick-mentor]");
      if (!btn) return;
      const id = btn.getAttribute("data-pick-mentor");
      state.mentorId = id;
      syncUI();
      document.getElementById("apply")?.scrollIntoView({ behavior: "smooth" });
      showToast(`${getMentor(id).name} 멘토가 선택되었습니다.`);
    });

    // Pick course / bundle
    document.querySelectorAll("[data-select-course]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.program = btn.getAttribute("data-select-course");
        syncUI();
        document.getElementById("apply")?.scrollIntoView({ behavior: "smooth" });
        showToast(`${DATA.courses[state.program].label} 코스가 선택되었습니다.`);
      });
    });

    document.querySelectorAll("[data-select-bundle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.bundle = btn.getAttribute("data-select-bundle");
        syncUI();
        document.getElementById("apply")?.scrollIntoView({ behavior: "smooth" });
        showToast(`${DATA.bundles[state.bundle].label} 옵션이 추가되었습니다.`);
      });
    });

    // Before / After toggle
    document.querySelectorAll("[data-ba]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.getAttribute("data-ba");
        document.querySelectorAll("[data-ba]").forEach((b) => b.classList.toggle("is-active", b === btn));
        document.querySelectorAll("[data-ba-panel]").forEach((p) => {
          p.hidden = p.getAttribute("data-ba-panel") !== mode;
        });
      });
    });

    // Form listeners
    const form = document.getElementById("applicationForm");
    if (form) {
      form.addEventListener("change", (e) => {
        const { name, value, checked } = e.target;
        if (name === "cafeGrade") {
          state.cafeGrade = value;
          syncUI();
        } else if (name === "program") {
          state.program = value;
          syncUI();
        } else if (name === "mentorId") {
          state.mentorId = value;
          renderSummarySidebar();
        } else if (name === "bundle") {
          state.bundle = value;
          renderSummarySidebar();
        } else if (name === "reviewDiscount") {
          state.reviewDiscount = checked;
          renderSummarySidebar();
        }
      });

      form.addEventListener("input", (e) => {
        if (e.target.name) setFieldError(e.target.name, "");
      });

      form.addEventListener("submit", handleFormSubmit);
    }

    document.getElementById("sidebarSubmitBtn")?.addEventListener("click", () => form?.requestSubmit());

    // Phone auto-hyphen
    const phoneInput = document.getElementById("applicantPhone");
    if (phoneInput) {
      phoneInput.addEventListener("input", () => {
        const digits = phoneInput.value.replace(/\D/g, "").slice(0, 11);
        let formatted = digits;
        if (digits.length > 7) formatted = `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
        else if (digits.length > 3) formatted = `${digits.slice(0, 3)}-${digits.slice(3)}`;
        phoneInput.value = formatted;
      });
    }

    // Quick chips
    document.querySelectorAll(".quick-chips").forEach((group) => {
      const targetId = group.getAttribute("data-fill-target");
      const mode = group.getAttribute("data-fill-mode") || "replace";
      const input = document.getElementById(targetId);
      if (!input) return;

      group.addEventListener("click", (e) => {
        const chip = e.target.closest(".quick-chip");
        if (!chip) return;
        const val = chip.textContent.trim();
        if (mode === "append" && input.value.trim()) {
          const existing = input.value.split(",").map((s) => s.trim()).filter(Boolean);
          if (!existing.includes(val)) {
            existing.push(val);
            input.value = existing.join(", ");
          }
        } else {
          input.value = val;
        }
        setFieldError(input.name, "");
        input.focus();
      });
    });

    // File upload with real Base64 reading (up to 10MB)
    const fileInput = document.getElementById("portfolioFile");
    const selectFileBtn = document.getElementById("selectFileBtn");
    const dropzone = document.getElementById("uploadDropzone");
    const fileListEl = document.getElementById("uploadFileList");

    const setAttachedFile = (file) => {
      if (!file) {
        state.attachedFile = null;
        if (fileInput) fileInput.value = "";
        if (fileListEl) {
          fileListEl.innerHTML = "";
          fileListEl.hidden = true;
        }
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        showToast("첨부 파일은 10MB 이하만 업로드할 수 있습니다. 대용량 파일은 구글 드라이브 링크를 입력해 주세요.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const raw = String(reader.result || "");
        const base64 = raw.includes(",") ? raw.split(",")[1] : "";
        state.attachedFile = { name: file.name, size: file.size, dataBase64: base64 };
        const sizeKB = Math.max(1, Math.round(file.size / 1024));
        if (fileListEl) {
          fileListEl.hidden = false;
          fileListEl.innerHTML = `
            <span class="uploaded-file-pill">
              📄 ${escapeHtml(file.name)} (${sizeKB.toLocaleString()} KB)
              <button type="button" id="removeAttachedFileBtn" aria-label="첨부 파일 제거">×</button>
            </span>
          `;
          document.getElementById("removeAttachedFileBtn")?.addEventListener("click", () => setAttachedFile(null));
        }
      };
      reader.readAsDataURL(file);
    };

    if (selectFileBtn && fileInput) {
      selectFileBtn.addEventListener("click", () => fileInput.click());
      fileInput.addEventListener("change", () => {
        if (fileInput.files?.[0]) setAttachedFile(fileInput.files[0]);
      });
    }

    if (dropzone) {
      ["dragenter", "dragover"].forEach((evt) => {
        dropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          dropzone.classList.add("is-dragover");
        });
      });
      ["dragleave", "drop"].forEach((evt) => {
        dropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          dropzone.classList.remove("is-dragover");
        });
      });
      dropzone.addEventListener("drop", (e) => {
        const file = e.dataTransfer?.files?.[0];
        if (file) setAttachedFile(file);
      });
    }

    // Modal controls
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close-modal")));
    });
    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        document.querySelectorAll(".modal-backdrop:not([hidden])").forEach((m) => closeModal(m.id));
      }
    });

    // Copy bank account
    document.getElementById("copyBankBtn")?.addEventListener("click", () => {
      const bank = (state.lastReceipt && state.lastReceipt.bankInfo) || state.bankInfo;
      copyText(`${bank.bankName} ${bank.bankAccount} ${bank.bankHolder}`, "입금 계좌 정보가 복사되었습니다.");
    });

    // Receipt copy & download
    document.getElementById("copyReceiptBtn")?.addEventListener("click", () => {
      if (state.lastReceipt) copyText(formatReceiptPlainText(state.lastReceipt), "신청 요약 내용이 복사되었습니다.");
    });

    document.getElementById("downloadReceiptBtn")?.addEventListener("click", () => {
      if (!state.lastReceipt) return;
      const blob = new Blob([JSON.stringify(state.lastReceipt, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${state.lastReceipt.id}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast("신청서 JSON 백업이 저장되었습니다.");
    });

    // Live lookup & history modal
    document.getElementById("openHistoryBtn")?.addEventListener("click", openHistoryModal);

    async function runLookup(q) {
      const query = String(q || "").trim();
      if (!query) return;
      const submitBtn = document.getElementById("lookupSubmitBtn");
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "조회 중...";
      }
      const remote = await lookupFromBackend(query);
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "실시간 조회";
      }

      if (remote && remote.matches) {
        renderLookupMatches(remote.matches, IS_GAS_MODE ? "Google Sheets 실시간" : "로컬 서버 실시간");
        return;
      }

      // Fallback to localStorage matches
      const lower = query.toLowerCase();
      const localMatches = loadApplications().filter(
        (r) => r.id.toLowerCase() === lower || (r.email || "").toLowerCase() === lower
      );
      renderLookupMatches(localMatches, "이 브라우저 저장 내역");
    }

    document.getElementById("lookupForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = document.getElementById("lookupQueryInput");
      runLookup(input?.value || "");
    });

    document.getElementById("historyList")?.addEventListener("click", (e) => {
      const liveBtn = e.target.closest("[data-live-check]");
      if (liveBtn) {
        const id = liveBtn.getAttribute("data-live-check");
        const input = document.getElementById("lookupQueryInput");
        if (input) input.value = id;
        runLookup(id);
        return;
      }
      const viewBtn = e.target.closest("[data-view-receipt]");
      if (viewBtn) {
        const id = viewBtn.getAttribute("data-view-receipt");
        const rec = loadApplications().find((r) => r.id === id);
        if (rec) {
          closeModal("historyModal");
          openReceiptModal(rec);
        }
        return;
      }
      const copyBtn = e.target.closest("[data-copy-receipt]");
      if (copyBtn) {
        const id = copyBtn.getAttribute("data-copy-receipt");
        const rec = loadApplications().find((r) => r.id === id);
        if (rec) copyText(formatReceiptPlainText(rec), "신청 요약 내용이 복사되었습니다.");
      }
    });

    document.getElementById("clearHistoryBtn")?.addEventListener("click", () => {
      localStorage.removeItem(STORAGE_KEY);
      updateHistoryBadge();
      openHistoryModal();
      showToast("저장된 브라우저 내역이 초기화되었습니다.");
    });
  }

  function init() {
    renderHIndexRadar();
    renderFaqs();
    syncUI();
    updateHistoryBadge();
    bindEvents();
    fetchPublicConfig();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
