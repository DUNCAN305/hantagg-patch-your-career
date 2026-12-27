/**
 * 한타지지 Patch Your Career — Operator Management Center Controller (admin.js)
 * Dual-mode: Local Python Server (server.py) OR Google Apps Script (config.js API_BASE)
 */
(function () {
  "use strict";

  const SESSION_KEY = "hantagg_pyc_admin_pw";
  const CFG = window.HANTAGG_PYC_CONFIG || {};
  const API_BASE = (CFG.API_BASE || "").trim();
  const IS_GAS_MODE = Boolean(API_BASE);

  let adminPassword = sessionStorage.getItem(SESSION_KEY) || "";
  let applications = [];
  let serverConfig = {};
  let selectedId = null;
  let activeFilter = "ALL";
  let activeMentorFilter = "ALL";
  let activeTemplate = "RECEIVED";
  let activeChannel = "email";

  const TEMPLATE_NEXT_STATUS = {
    RECEIVED: "PAYMENT_PENDING",
    PAYMENT_CONFIRMED: "PAYMENT_CONFIRMED",
    SCHEDULED: "SCHEDULED",
    COMPLETED: "COMPLETED"
  };

  const TEMPLATE_LABELS = {
    RECEIVED: "접수·입금 안내",
    PAYMENT_CONFIRMED: "입금 확인 · 멘토 배정 안내",
    SCHEDULED: "1:1 일정 확정 안내",
    COMPLETED: "컨설팅 완료 · 후기 할인 안내"
  };

  const formatKRW = (n) => `${Number(n || 0).toLocaleString("ko-KR")}원`;

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 3000);
  }

  async function apiCall(action, payload = {}, localSpec = null) {
    let res;
    if (IS_GAS_MODE) {
      res = await fetch(API_BASE, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action, adminPassword, ...payload })
      });
    } else {
      const spec = localSpec || { method: "GET", url: "/api/applications" };
      const headers = { "X-Admin-Password": adminPassword };
      const init = { method: spec.method, headers };
      if (spec.method !== "GET") {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify({ ...payload, adminPassword });
      }
      res = await fetch(spec.url, init);
    }

    const data = await res.json().catch(() => ({}));
    if (res.status === 401 || data.unauthorized) {
      handleUnauthorized();
      throw new Error(data.error || "운영자 인증이 필요합니다.");
    }
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || data.message || `HTTP ${res.status}`);
    }
    return data;
  }

  function showAuthGate(errorMsg = "") {
    document.getElementById("authGate").hidden = false;
    document.getElementById("adminMain").hidden = true;
    document.getElementById("exportCsvBtn").hidden = true;
    document.getElementById("openSettingsBtn").hidden = true;
    document.getElementById("logoutBtn").hidden = true;
    document.getElementById("authError").textContent = errorMsg;
  }

  function showDashboard() {
    document.getElementById("authGate").hidden = true;
    document.getElementById("adminMain").hidden = false;
    document.getElementById("exportCsvBtn").hidden = false;
    document.getElementById("openSettingsBtn").hidden = false;
    document.getElementById("logoutBtn").hidden = false;
    document.getElementById("authError").textContent = "";
  }

  function handleUnauthorized() {
    adminPassword = "";
    sessionStorage.removeItem(SESSION_KEY);
    showAuthGate("인증이 만료되었거나 비밀번호가 일치하지 않습니다.");
  }

  async function loadAll() {
    try {
      const [appsData, cfgData] = await Promise.all([
        apiCall("listApplications", {}, { method: "GET", url: "/api/applications" }),
        apiCall("getConfig", {}, { method: "GET", url: "/api/config" })
      ]);
      applications = appsData.applications || [];
      serverConfig = cfgData.config || {};

      renderKpis();
      renderQueue();
      if (selectedId && applications.some((a) => a.id === selectedId)) {
        renderDetail(selectedId);
      } else if (applications.length > 0) {
        selectApplication(applications[0].id);
      } else {
        selectedId = null;
        document.getElementById("detailEmpty").hidden = false;
        document.getElementById("detailContent").hidden = true;
      }
    } catch (err) {
      if (adminPassword) showToast(`불러오기 오류: ${err.message}`);
    }
  }

  function renderKpis() {
    const total = applications.length;
    const pending = applications.filter((a) => a.statusCode === "RECEIVED" || a.statusCode === "PAYMENT_PENDING").length;
    const scheduled = applications.filter((a) => a.statusCode === "PAYMENT_CONFIRMED" || a.statusCode === "SCHEDULED").length;
    const completed = applications.filter((a) => a.statusCode === "COMPLETED").length;

    document.getElementById("kpiTotal").textContent = String(total);
    document.getElementById("kpiPending").textContent = String(pending);
    document.getElementById("kpiScheduled").textContent = String(scheduled);
    document.getElementById("kpiCompleted").textContent = String(completed);

    document.getElementById("kpiModeLabel").textContent = IS_GAS_MODE ? "Google Sheets 실시간" : "로컬 서버 실시간";
    const statusBits = [];
    if (IS_GAS_MODE) statusBits.push("Sheets·Drive·Gmail 연동됨");
    else statusBits.push(serverConfig.smtpConfigured ? "SMTP 이메일 연동됨" : "로컬 모드 (메일앱/복사 지원)");
    if (serverConfig.webhookUrl) statusBits.push("웹훅 연동됨");
    document.getElementById("kpiAutomationStatus").textContent = statusBits.join(" · ");
  }

  function getFilteredApps() {
    const q = (document.getElementById("queueSearch")?.value || "").trim().toLowerCase();
    return applications.filter((a) => {
      if (activeFilter === "PENDING" && !["RECEIVED", "PAYMENT_PENDING"].includes(a.statusCode)) return false;
      if (activeFilter === "ACTIVE" && !["PAYMENT_CONFIRMED", "SCHEDULED"].includes(a.statusCode)) return false;
      if (activeFilter === "COMPLETED" && a.statusCode !== "COMPLETED") return false;
      if (activeMentorFilter !== "ALL" && a.mentorId !== activeMentorFilter) return false;
      if (q) {
        const hay = `${a.id} ${a.name} ${a.cafeNickname} ${a.email} ${a.mentorName} ${a.targetRole}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderQueue() {
    const listEl = document.getElementById("queueList");
    if (!listEl) return;
    const items = getFilteredApps();

    if (items.length === 0) {
      listEl.innerHTML = `<div class="queue-empty">조건에 맞는 컨설팅 신청 내역이 없습니다.</div>`;
      return;
    }

    listEl.innerHTML = items
      .map((a) => {
        const label = a.statusMeta?.label || a.status || a.statusCode;
        return `
          <button type="button" class="queue-item ${a.id === selectedId ? "is-selected" : ""}" data-select-id="${escapeHtml(a.id)}">
            <div class="queue-item-top">
              <span class="mono queue-item-id">${escapeHtml(a.id)}</span>
              <span class="status-pill st-${escapeHtml(a.statusCode)}">${escapeHtml(label)}</span>
            </div>
            <div class="queue-item-name">${escapeHtml(a.name)} <span style="font-weight:500;color:#64748b;font-size:0.82rem;">(${escapeHtml(a.cafeNickname || "-")})</span></div>
            <div class="queue-item-meta">${escapeHtml(a.mentorName)} · ${escapeHtml(a.programLabel)} · <strong class="mono">${formatKRW(a.totalPrice)}</strong></div>
          </button>
        `;
      })
      .join("");
  }

  function selectApplication(id) {
    selectedId = id;
    renderQueue();
    renderDetail(id);
  }

  function getSelectedApp() {
    return applications.find((a) => a.id === selectedId) || null;
  }

  function renderDetail(id) {
    const app = applications.find((a) => a.id === id);
    const emptyEl = document.getElementById("detailEmpty");
    const contentEl = document.getElementById("detailContent");
    if (!app) {
      emptyEl.hidden = false;
      contentEl.hidden = true;
      return;
    }
    emptyEl.hidden = true;
    contentEl.hidden = false;

    const statusLabel = app.statusMeta?.label || app.status || app.statusCode;
    document.getElementById("detId").textContent = app.id;
    const badge = document.getElementById("detStatusBadge");
    badge.textContent = statusLabel;
    badge.className = `status-pill st-${app.statusCode}`;
    document.getElementById("detTime").textContent = `접수: ${app.submittedAt}`;
    document.getElementById("detName").textContent = `${app.name} (${app.gender || "-"})`;
    document.getElementById("detPlanSummary").textContent = `${app.mentorName} · ${app.programLabel} · ${formatKRW(app.totalPrice)}`;
    document.getElementById("detContact").textContent = `${app.email} · ${app.phone} · 카페 닉네임: ${app.cafeNickname} · 디스코드: ${app.discordId || "미기재"}`;

    document.getElementById("statusSelect").value = app.statusCode;
    document.getElementById("scheduledAtInput").value = app.scheduledAt || "";
    document.getElementById("operatorMemo").value = app.operatorMemo || "";

    const profileRows = [
      ["희망 멘토", `${app.mentorName} (${app.mentorExperience || ""})`],
      ["신청 코스", app.programLabel],
      ["카페 등급", app.cafeGradeLabel],
      ["커리어 리포트 결합", app.bundleLabel],
      ["예상 결제 금액", `${formatKRW(app.totalPrice)}${app.reviewDiscount ? " (후기 -5,000원 예정)" : ""}`],
      ["전공 / 현재 상황", `${app.major || "-"} / ${app.currentStatus || "-"}`],
      ["희망 분야 및 목표", app.targetRole || "-"]
    ];
    document.getElementById("detProfileDl").innerHTML = profileRows
      .map(
        ([k, v]) => `
        <div class="info-dl-row">
          <dt>${escapeHtml(k)}</dt>
          <dd>${escapeHtml(v)}</dd>
        </div>
      `
      )
      .join("");

    // Files & links
    const filesHtml = [];
    if (app.portfolioDriveUrl) {
      filesHtml.push(
        `<a href="${escapeHtml(app.portfolioDriveUrl)}" target="_blank" rel="noopener noreferrer" class="file-link-pill">📎 ${escapeHtml(app.portfolioFileName || "첨부 파일 다운로드")}</a>`
      );
    } else if (app.portfolioFileName) {
      filesHtml.push(`<span class="file-link-pill">📎 ${escapeHtml(app.portfolioFileName)}</span>`);
    }
    if (app.portfolioUrl) {
      filesHtml.push(
        `<a href="${escapeHtml(app.portfolioUrl)}" target="_blank" rel="noopener noreferrer" class="file-link-pill">🔗 포트폴리오 링크 열기</a>`
      );
    }
    document.getElementById("detFilesList").innerHTML =
      filesHtml.length > 0 ? filesHtml.join("") : `<span style="font-size:0.82rem;color:#94a3b8;">첨부된 이력서/포트폴리오 없음</span>`;

    document.getElementById("detConcerns").textContent = app.concerns || "(작성된 고민 없음)";
    const extraEl = document.getElementById("detExtra");
    if (app.extraMessage) {
      extraEl.hidden = false;
      extraEl.textContent = `추가 전달사항: ${app.extraMessage}`;
    } else {
      extraEl.hidden = true;
    }

    // Guidance templates
    renderComposerForApp(app);

    // Notification log
    const logEl = document.getElementById("notificationLog");
    const logs = app.notifications || [];
    if (logs.length === 0) {
      logEl.innerHTML = `<div class="queue-empty" style="padding:20px;">아직 발송된 안내 이력이 없습니다.</div>`;
    } else {
      logEl.innerHTML = logs
        .map(
          (l) => `
          <div class="log-item">
            <div class="log-item-head">
              <strong>${escapeHtml(l.stage)} · ${escapeHtml(l.channel)}</strong>
              <span>${escapeHtml(l.sentAt)}</span>
            </div>
            <p>${escapeHtml(l.result)}</p>
          </div>
        `
        )
        .join("");
    }
  }

  function renderComposerForApp(app) {
    const tpl = (app.templates && app.templates[activeTemplate]) || { subject: "", emailBody: "", kakaoBody: "" };
    const subjectGroup = document.getElementById("subjectGroup");
    const subjectInput = document.getElementById("msgSubject");
    const bodyInput = document.getElementById("msgBody");
    const sendBtn = document.getElementById("sendEmailBtn");
    const hint = document.getElementById("smtpHintText");

    subjectGroup.hidden = activeChannel !== "email";
    subjectInput.value = tpl.subject || "";
    bodyInput.value = activeChannel === "email" ? tpl.emailBody || "" : tpl.kakaoBody || "";

    if (IS_GAS_MODE) {
      sendBtn.textContent = "이메일 자동 발송 (Gmail)";
      sendBtn.disabled = false;
      hint.textContent = "Google Apps Script GmailApp을 통해 한타지지 계정에서 신청자 이메일로 즉시 발송됩니다.";
    } else if (serverConfig.smtpConfigured) {
      sendBtn.textContent = "이메일 자동 발송 (SMTP)";
      sendBtn.disabled = false;
      hint.textContent = "설정된 SMTP 계정으로 즉시 발송되며 발송 이력이 자동 저장됩니다.";
    } else {
      sendBtn.textContent = "이메일 자동 발송 (미설정)";
      sendBtn.disabled = true;
      hint.textContent = "로컬 실행 중입니다. [메일 앱 열기 & 기록] 또는 [안내문 복사 & 기록]을 사용하거나 Apps Script 배포 후 Gmail 자동 발송을 이용하세요.";
    }
  }

  function replaceAppInState(updated) {
    const idx = applications.findIndex((a) => a.id === updated.id);
    if (idx >= 0) applications[idx] = updated;
    renderKpis();
    renderQueue();
    renderDetail(updated.id);
  }

  async function updateCurrentApp(patch) {
    const app = getSelectedApp();
    if (!app) return;
    try {
      const data = await apiCall(
        "updateApplication",
        { id: app.id, ...patch },
        { method: "PATCH", url: `/api/applications/${encodeURIComponent(app.id)}` }
      );
      if (data.application) replaceAppInState(data.application);
      showToast("변경 사항이 저장되었습니다.");
    } catch (err) {
      showToast(`저장 실패: ${err.message}`);
    }
  }

  async function sendOrLogGuidance(channel) {
    const app = getSelectedApp();
    if (!app) return;
    const subject = document.getElementById("msgSubject").value.trim();
    const message = document.getElementById("msgBody").value.trim();
    const syncStatus = document.getElementById("syncStatusOnSend").checked;
    const nextStatus = syncStatus ? TEMPLATE_NEXT_STATUS[activeTemplate] : undefined;
    const scheduledAt = document.getElementById("scheduledAtInput").value.trim();

    if (channel === "kakao") {
      try {
        await navigator.clipboard.writeText(message);
      } catch {
        const ta = document.createElement("textarea");
        ta.value = message;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
    } else if (channel === "mailto") {
      window.open(`mailto:${encodeURIComponent(app.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`, "_blank");
    }

    try {
      const data = await apiCall(
        "notifyApplicant",
        {
          id: app.id,
          channel,
          stage: TEMPLATE_LABELS[activeTemplate] || "안내 발송",
          subject,
          message,
          nextStatus,
          scheduledAt
        },
        { method: "POST", url: `/api/applications/${encodeURIComponent(app.id)}/notify` }
      );
      if (data.application) replaceAppInState(data.application);
      showToast(channel === "kakao" ? "안내문이 복사되고 발송 이력이 기록되었습니다." : data.message || "안내 발송 완료!");
    } catch (err) {
      showToast(`안내 처리 실패: ${err.message}`);
    }
  }

  function exportCsv() {
    if (applications.length === 0) {
      showToast("내보낼 신청 내역이 없습니다.");
      return;
    }
    const headers = [
      "접수번호", "접수일시", "진행상태", "확정일시", "멘토", "프로그램", "카페등급",
      "커리어리포트결합", "후기할인예정", "예상결제금액", "성명", "성별", "이메일", "연락처",
      "카페닉네임", "디스코드ID", "전공", "현재상황", "희망분야및목표", "고민", "추가전달",
      "첨부파일", "포트폴리오링크", "운영자메모"
    ];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [headers.map(esc).join(",")];
    applications.forEach((a) => {
      rows.push(
        [
          a.id, a.submittedAt, a.statusMeta?.label || a.status, a.scheduledAt, a.mentorName,
          a.programLabel, a.cafeGradeLabel, a.bundleLabel, a.reviewDiscount ? "예정" : "미선택",
          a.totalPrice, a.name, a.gender, a.email, a.phone, a.cafeNickname, a.discordId,
          a.major, a.currentStatus, a.targetRole, a.concerns, a.extraMessage,
          a.portfolioDriveUrl || a.portfolioFileName, a.portfolioUrl, a.operatorMemo
        ]
          .map(esc)
          .join(",")
      );
    });
    const blob = new Blob(["\uFEFF" + rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hantagg-patch-your-career-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("CSV 파일이 다운로드되었습니다.");
  }

  function openSettingsModal() {
    document.getElementById("cfgBankName").value = serverConfig.bankName || "";
    document.getElementById("cfgBankHolder").value = serverConfig.bankHolder || "";
    document.getElementById("cfgBankAccount").value = serverConfig.bankAccount || "";
    document.getElementById("cfgContactEmail").value = serverConfig.contactEmail || "";
    document.getElementById("cfgAdminNotifyEmail").value = serverConfig.adminNotifyEmail || "";
    document.getElementById("cfgCafeUrl").value = serverConfig.cafeUrl || "";
    document.getElementById("cfgWebhookUrl").value = serverConfig.webhookUrl || "";
    document.getElementById("cfgAutoSendEmail").checked = Boolean(serverConfig.autoSendEmail);
    document.getElementById("cfgAutoNotifyWebhook").checked = Boolean(serverConfig.autoNotifyWebhook);
    document.getElementById("settingsModal").hidden = false;
  }

  function bindEvents() {
    // Login
    document.getElementById("adminLoginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const pw = document.getElementById("adminPasswordInput").value;
      document.getElementById("authError").textContent = "";
      adminPassword = pw;
      try {
        await apiCall("login", { adminPassword: pw }, { method: "POST", url: "/api/admin/login" });
        sessionStorage.setItem(SESSION_KEY, pw);
        document.getElementById("adminPasswordInput").value = "";
        showDashboard();
        await loadAll();
      } catch (err) {
        adminPassword = "";
        sessionStorage.removeItem(SESSION_KEY);
        document.getElementById("authError").textContent = err.message || "비밀번호가 올바르지 않습니다.";
      }
    });

    document.getElementById("logoutBtn").addEventListener("click", () => {
      adminPassword = "";
      sessionStorage.removeItem(SESSION_KEY);
      showAuthGate("");
      showToast("로그아웃되었습니다.");
    });

    document.getElementById("refreshBtn").addEventListener("click", loadAll);
    document.getElementById("exportCsvBtn").addEventListener("click", exportCsv);
    document.getElementById("openSettingsBtn").addEventListener("click", openSettingsModal);
    document.getElementById("closeSettingsBtn").addEventListener("click", () => {
      document.getElementById("settingsModal").hidden = true;
    });

    // Queue filters & selection
    document.getElementById("queueFilters").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-filter]");
      if (!btn) return;
      activeFilter = btn.getAttribute("data-filter");
      document.querySelectorAll("#queueFilters .q-filter").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderQueue();
    });

    document.getElementById("mentorFilterSelect").addEventListener("change", (e) => {
      activeMentorFilter = e.target.value;
      renderQueue();
    });

    document.getElementById("queueSearch").addEventListener("input", renderQueue);

    document.getElementById("queueList").addEventListener("click", (e) => {
      const item = e.target.closest("[data-select-id]");
      if (item) selectApplication(item.getAttribute("data-select-id"));
    });

    // Status, schedule, memo updates
    document.getElementById("statusSelect").addEventListener("change", (e) => {
      updateCurrentApp({ statusCode: e.target.value });
    });

    document.getElementById("saveScheduleBtn").addEventListener("click", () => {
      const val = document.getElementById("scheduledAtInput").value.trim();
      updateCurrentApp({ scheduledAt: val, ...(val ? { statusCode: "SCHEDULED" } : {}) });
    });

    document.getElementById("saveMemoBtn").addEventListener("click", () => {
      updateCurrentApp({ operatorMemo: document.getElementById("operatorMemo").value });
    });

    // Guidance composer tabs & actions
    document.getElementById("templateTabs").addEventListener("click", (e) => {
      const tab = e.target.closest("[data-tpl]");
      if (!tab) return;
      activeTemplate = tab.getAttribute("data-tpl");
      document.querySelectorAll("#templateTabs .tpl-tab").forEach((t) => t.classList.toggle("is-active", t === tab));
      const app = getSelectedApp();
      if (app) renderComposerForApp(app);
    });

    document.querySelectorAll(".ch-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeChannel = btn.getAttribute("data-channel");
        document.querySelectorAll(".ch-pill").forEach((b) => b.classList.toggle("is-active", b === btn));
        const app = getSelectedApp();
        if (app) renderComposerForApp(app);
      });
    });

    document.getElementById("sendEmailBtn").addEventListener("click", () => sendOrLogGuidance("smtp"));
    document.getElementById("openMailtoBtn").addEventListener("click", () => sendOrLogGuidance("mailto"));
    document.getElementById("copyMessageBtn").addEventListener("click", () => sendOrLogGuidance("kakao"));

    // Settings form
    document.getElementById("settingsForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const updated = {
        bankName: document.getElementById("cfgBankName").value.trim(),
        bankHolder: document.getElementById("cfgBankHolder").value.trim(),
        bankAccount: document.getElementById("cfgBankAccount").value.trim(),
        contactEmail: document.getElementById("cfgContactEmail").value.trim(),
        adminNotifyEmail: document.getElementById("cfgAdminNotifyEmail").value.trim(),
        cafeUrl: document.getElementById("cfgCafeUrl").value.trim(),
        webhookUrl: document.getElementById("cfgWebhookUrl").value.trim(),
        autoSendEmail: document.getElementById("cfgAutoSendEmail").checked,
        autoNotifyWebhook: document.getElementById("cfgAutoNotifyWebhook").checked
      };
      try {
        const res = await apiCall("saveConfig", { config: updated }, { method: "PUT", url: "/api/config" });
        serverConfig = res.config || serverConfig;
        document.getElementById("settingsModal").hidden = true;
        await loadAll();
        showToast("운영 설정이 저장되었습니다.");
      } catch (err) {
        showToast(`설정 저장 실패: ${err.message}`);
      }
    });

    document.getElementById("testWebhookBtn").addEventListener("click", async () => {
      const url = document.getElementById("cfgWebhookUrl").value.trim();
      try {
        const res = await apiCall("testWebhook", { webhookUrl: url }, { method: "POST", url: "/api/config/test-webhook" });
        showToast(res.message || "웹훅 테스트 완료!");
      } catch (err) {
        showToast(`웹훅 테스트 실패: ${err.message}`);
      }
    });

    document.getElementById("changePwForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const newPw = document.getElementById("newAdminPw").value.trim();
      if (newPw.length < 6) {
        showToast("새 비밀번호는 6자 이상이어야 합니다.");
        return;
      }
      try {
        await apiCall("changePassword", { newPassword: newPw }, { method: "POST", url: "/api/admin/change-password" });
        adminPassword = newPw;
        sessionStorage.setItem(SESSION_KEY, newPw);
        document.getElementById("newAdminPw").value = "";
        showToast("운영자 비밀번호가 변경되었습니다.");
      } catch (err) {
        showToast(`비밀번호 변경 실패: ${err.message}`);
      }
    });
  }

  async function init() {
    bindEvents();
    if (adminPassword) {
      try {
        await apiCall("login", { adminPassword }, { method: "POST", url: "/api/admin/login" });
        showDashboard();
        await loadAll();
        return;
      } catch {
        adminPassword = "";
        sessionStorage.removeItem(SESSION_KEY);
      }
    }
    showAuthGate("");
  }

  init();
})();
