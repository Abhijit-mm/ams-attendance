/**
 * AMS – Attendance Management System
 * Phase 2 Company Dashboard Logic (Workers, Daily Attendance, Settings)
 */

(function () {
  "use strict";

  const SECTION_TITLES = {
    dashboard: "Dashboard",
    workers: "Workers",
    attendance: "Attendance",
    salary: "Salary",
    reports: "Reports",
    settings: "Settings",
  };

  let activeCompany = null;
  let toastTimer = null;

  function showToast(message, isError = false) {
    const el = document.getElementById("toast-banner");
    if (!el) return;
    el.textContent = message;
    el.classList.toggle("is-error", isError);
    el.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      el.hidden = true;
    }, 3200);
  }

  function resolveSelectedCompany(companies) {
    const stored = window.AMS.getSelectedCompany();
    const params = new URLSearchParams(window.location.search);
    const urlCompanyId = params.get("companyId");

    if (urlCompanyId) {
      if (stored && stored.id === urlCompanyId) return stored;
      const matched = window.AMS.findCompanyById(companies, urlCompanyId);
      if (matched) {
        window.AMS.saveSelectedCompany(matched);
        return window.AMS.getSelectedCompany();
      }
    }
    return stored;
  }

  function populateCompanyInfo(company) {
    document.title = `${company.name} (${company.id}) | AMS`;

    const nameEl = document.getElementById("company-name");
    const idEl = document.getElementById("company-id");
    const sidebarNameEl = document.getElementById("sidebar-company-name");
    const sidebarIdEl = document.getElementById("sidebar-company-id");
    const headerBadgeEl = document.getElementById("header-company-badge");

    if (nameEl) nameEl.textContent = company.name;
    if (idEl) idEl.textContent = company.id;
    if (sidebarNameEl) sidebarNameEl.textContent = company.name;
    if (sidebarIdEl) sidebarIdEl.textContent = company.id;
    if (headerBadgeEl) headerBadgeEl.textContent = company.id;

    document.querySelectorAll('[data-bind="company-name"]').forEach((el) => {
      el.textContent = company.name;
    });
    document.querySelectorAll('[data-bind="company-id"]').forEach((el) => {
      el.textContent = company.id;
    });

    updateDataSourcePill();
  }

  function updateDataSourcePill() {
    const pill = document.getElementById("data-source-pill");
    if (!pill || !window.AMS_API) return;
    if (window.AMS_API.isSupabaseActive && window.AMS_API.isSupabaseActive()) {
      pill.textContent = "Supabase Live";
    } else if (window.AMS_API.isSheetsActive()) {
      pill.textContent = "Google Sheets Live";
    } else {
      pill.textContent = "Local Demo Mode";
    }
  }

  function showMissingCompanyState() {
    const banner = document.getElementById("missing-company-banner");
    if (banner) banner.hidden = false;
    populateCompanyInfo({ id: "NOT SELECTED", name: "No Company Selected" });
  }

  function goBackToHomepage() {
    window.location.href = "index.html";
  }

  function setupMobileDrawer() {
    const sidebar = document.getElementById("sidebar");
    const overlay = document.getElementById("sidebar-overlay");
    const openBtn = document.getElementById("menu-toggle-btn");
    const closeBtn = document.getElementById("sidebar-close-btn");

    if (!sidebar || !overlay || !openBtn || !closeBtn) return { close: () => {} };

    function open() {
      sidebar.classList.add("is-open");
      overlay.hidden = false;
      requestAnimationFrame(() => overlay.classList.add("is-visible"));
      openBtn.setAttribute("aria-expanded", "true");
    }

    function close() {
      sidebar.classList.remove("is-open");
      overlay.classList.remove("is-visible");
      openBtn.setAttribute("aria-expanded", "false");
      window.setTimeout(() => {
        if (!overlay.classList.contains("is-visible")) overlay.hidden = true;
      }, 200);
    }

    openBtn.addEventListener("click", open);
    closeBtn.addEventListener("click", close);
    overlay.addEventListener("click", close);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") close();
    });

    return { close };
  }

  async function refreshDashboardKPIs() {
    if (!activeCompany || !window.AMS_API) return;
    const today = window.AMS_API.todayIso();
    const todayEl = document.getElementById("dashboard-today-label");
    if (todayEl) todayEl.textContent = today;

    const summary = await window.AMS_API.getSummary(activeCompany.id, today);
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };
    set("kpi-total-workers", summary.totalWorkers);
    const pendingNote = summary.pendingWorkers ? ` • ${summary.pendingWorkers} pending` : "";
    set("kpi-active-workers", `${summary.activeWorkers} active${pendingNote}`);
    set("kpi-present-today", summary.presentToday);
    set("kpi-halfday-today", summary.halfDayToday);
    set("kpi-absent-today", summary.absentToday);
  }

  function statusBadgeClass(status) {
    const st = String(status || "Active").toLowerCase();
    if (st === "pending") return "badge-pending";
    if (st === "inactive" || st === "rejected") return "badge-inactive";
    return "badge-active";
  }

  async function renderWorkersTable() {
    if (!activeCompany || !window.AMS_API) return;
    const tbody = document.getElementById("workers-table-body");
    if (!tbody) return;

    const workers = await window.AMS_API.getWorkers(activeCompany.id);
    populatePaymentWorkerDropdown(workers);

    if (workers.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="empty-cell">No workers added yet. Use the form above to add your first worker.</td></tr>';
      return;
    }

    // Show Pending workers at the top so admin notices them immediately
    const sorted = [...workers].sort((a, b) => {
      const aP = a.status === "Pending" ? 0 : 1;
      const bP = b.status === "Pending" ? 0 : 1;
      return aP - bP;
    });

    tbody.innerHTML = sorted
      .map((w) => {
        const st = w.status || "Active";
        let actionsHtml = "";
        if (st === "Pending") {
          actionsHtml = `
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="success-btn" style="padding:5px 10px; font-size:0.8rem;" data-set-status="Active" data-worker-id="${escapeHtml(w.workerId)}">Approve</button>
              <button type="button" class="outline-btn" style="padding:5px 10px; font-size:0.8rem; color:#dc2626; border-color:#fca5a5;" data-set-status="Rejected" data-worker-id="${escapeHtml(w.workerId)}">Reject</button>
            </div>`;
        } else {
          const nextSt = st === "Active" ? "Inactive" : "Active";
          const label = st === "Active" ? "Deactivate" : "Activate";
          actionsHtml = `
            <button type="button" class="outline-btn" data-set-status="${nextSt}" data-worker-id="${escapeHtml(w.workerId)}">
              ${label}
            </button>`;
        }
        return `
      <tr>
        <td><strong>${escapeHtml(w.workerId)}</strong></td>
        <td>${escapeHtml(w.fullName)}${w.photoUrl ? ` <a href="${escapeHtml(w.photoUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:0.76rem; color:#047857; font-weight:600; text-decoration:underline;">[Face Photo]</a>` : ""}</td>
        <td>${escapeHtml(w.mobileNumber)}</td>
        <td>${escapeHtml(String(w.joiningDate || "—").slice(0, 10))}</td>
        <td><span class="${statusBadgeClass(st)}">${escapeHtml(st)}</span></td>
        <td>${actionsHtml}</td>
      </tr>`;
      })
      .join("");

    tbody.querySelectorAll("[data-set-status]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-worker-id");
        const nextStatus = btn.getAttribute("data-set-status");
        btn.disabled = true;
        try {
          await window.AMS_API.updateWorkerStatus(id, activeCompany.id, nextStatus);
          await Promise.all([
            renderWorkersTable(),
            renderAttendanceList(),
            refreshDashboardKPIs(),
          ]);
          showToast(`Worker ${id} marked as ${nextStatus}`);
        } catch (err) {
          showToast(`Failed to update status: ${err.message}`, true);
          btn.disabled = false;
        }
      });
    });
  }

  function getGpsText() {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve("");
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(`${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`),
        () => resolve(""),
        { enableHighAccuracy: true, timeout: 4000 }
      );
    });
  }

  function formatGpsLink(gps) {
    if (!gps) return "";
    const clean = String(gps).replace(/\s+/g, "");
    return `(<a href="https://maps.google.com/?q=${encodeURIComponent(clean)}" target="_blank" rel="noopener noreferrer" style="color:#1d4ed8; text-decoration:underline;">Map</a>)`;
  }

  function formatSelfieLink(url, label) {
    if (!url) return "";
    return ` <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="color:#047857; font-weight:600; text-decoration:underline;">[${label}]</a>`;
  }

  async function renderAttendanceList() {
    if (!activeCompany || !window.AMS_API) return;
    const container = document.getElementById("attendance-list");
    const dateInput = document.getElementById("attendance-date-input");
    if (!container || !dateInput) return;

    const selectedDate = dateInput.value || window.AMS_API.todayIso();
    const [allWorkers, records] = await Promise.all([
      window.AMS_API.getWorkers(activeCompany.id),
      window.AMS_API.getAttendance(activeCompany.id, selectedDate),
    ]);
    const workers = allWorkers.filter((w) => (w.status || "Active") === "Active");
    const recMap = new Map(records.map((r) => [r.workerId, r]));

    if (workers.length === 0) {
      container.innerHTML =
        '<div class="empty-state">Add or approve active workers in the <strong>Workers</strong> tab first to start marking attendance.</div>';
      return;
    }

    container.innerHTML = workers
      .map((w) => {
        const rec = recMap.get(w.workerId) || {};
        const status = rec.status || "";
        return `
        <div class="attendance-card" data-worker-card="${escapeHtml(w.workerId)}">
          <div class="attendance-card-top">
            <div>
              <p class="attendance-worker-name">${escapeHtml(w.fullName)}</p>
              <span class="attendance-worker-meta">${escapeHtml(w.workerId)} &bull; ${escapeHtml(w.mobileNumber)}</span>
            </div>
            <div class="status-btn-group">
              <button type="button" class="status-chip ${status === "Present" ? "is-present" : ""}" data-mark="Present" data-worker="${escapeHtml(w.workerId)}">Present</button>
              <button type="button" class="status-chip ${status === "Half-Day" ? "is-half" : ""}" data-mark="Half-Day" data-worker="${escapeHtml(w.workerId)}">Half-Day</button>
              <button type="button" class="status-chip ${status === "Absent" ? "is-absent" : ""}" data-mark="Absent" data-worker="${escapeHtml(w.workerId)}">Absent</button>
            </div>
          </div>
          <div class="attendance-meta-row">
            <span>
              IN: <strong>${escapeHtml(rec.timeIn || "—")}</strong>
              ${formatGpsLink(rec.gpsIn)}${formatSelfieLink(rec.selfieInUrl, "Selfie IN")}
              &nbsp;|&nbsp;
              OUT: <strong>${escapeHtml(rec.timeOut || "—")}</strong>
              ${formatGpsLink(rec.gpsOut)}${formatSelfieLink(rec.selfieOutUrl, "Selfie OUT")}
            </span>
            <div class="punch-actions">
              <button type="button" class="punch-btn" data-punch="in" data-worker="${escapeHtml(w.workerId)}">Punch IN + GPS</button>
              <button type="button" class="punch-btn" data-punch="out" data-worker="${escapeHtml(w.workerId)}">Punch OUT + GPS</button>
            </div>
          </div>
        </div>`;
      })
      .join("");

    container.querySelectorAll("[data-mark]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const workerId = btn.getAttribute("data-worker");
        const status = btn.getAttribute("data-mark");
        const existing = recMap.get(workerId) || {};
        try {
          await window.AMS_API.saveAttendance({
            date: selectedDate,
            companyId: activeCompany.id,
            workerId,
            status,
            timeIn: status === "Absent" ? "" : (existing.timeIn || window.AMS_API.nowTime()),
          });
          await renderAttendanceList();
          await refreshDashboardKPIs();
          showToast(`Marked ${workerId} as ${status}`);
        } catch (err) {
          showToast(`Failed to save attendance: ${err.message}`, true);
        }
      });
    });

    container.querySelectorAll("[data-punch]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const workerId = btn.getAttribute("data-worker");
        const kind = btn.getAttribute("data-punch");
        const existing = recMap.get(workerId) || {};
        btn.disabled = true;
        const gps = await getGpsText();
        const time = window.AMS_API.nowTime();
        try {
          await window.AMS_API.saveAttendance({
            date: selectedDate,
            companyId: activeCompany.id,
            workerId,
            status: existing.status || "Present",
            timeIn: kind === "in" ? time : (existing.timeIn || ""),
            timeOut: kind === "out" ? time : (existing.timeOut || ""),
            gpsIn: kind === "in" ? gps : (existing.gpsIn || ""),
            gpsOut: kind === "out" ? gps : (existing.gpsOut || ""),
          });
          await renderAttendanceList();
          await refreshDashboardKPIs();
          showToast(
            `Recorded Punch ${kind.toUpperCase()} for ${workerId} at ${time}${gps ? ` (${gps})` : ""}`
          );
        } catch (err) {
          showToast(`Punch failed: ${err.message}`, true);
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function setupSectionNavigation(drawer) {
    const navButtons = document.querySelectorAll(".nav-item[data-section]");
    const panels = document.querySelectorAll(".module-panel[data-panel]");
    const titleEl = document.getElementById("topbar-section-title");
    const SECTION_STORAGE_KEY = "ams_active_section_v1";

    function activateSection(sectionKey, updateUrl = true) {
      const validKey = SECTION_TITLES[sectionKey] ? sectionKey : "dashboard";

      navButtons.forEach((btn) => {
        const isActive = btn.dataset.section === validKey;
        btn.classList.toggle("is-active", isActive);
        if (isActive) btn.setAttribute("aria-current", "page");
        else btn.removeAttribute("aria-current");
      });
      panels.forEach((panel) => {
        panel.hidden = panel.dataset.panel !== validKey;
      });
      if (titleEl && SECTION_TITLES[validKey]) {
        titleEl.textContent = SECTION_TITLES[validKey];
      }

      try {
        sessionStorage.setItem(SECTION_STORAGE_KEY, validKey);
      } catch {
        // ignore storage errors
      }
      if (updateUrl && window.history && window.history.replaceState) {
        const nextHash = validKey === "dashboard" ? "" : `#${validKey}`;
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${window.location.search}${nextHash}`
        );
      }

      drawer.close();
    }

    navButtons.forEach((btn) => {
      btn.addEventListener("click", () => activateSection(btn.dataset.section));
    });

    const quickWorkerBtn = document.getElementById("quick-add-worker-btn");
    if (quickWorkerBtn) quickWorkerBtn.addEventListener("click", () => activateSection("workers"));
    const quickAttBtn = document.getElementById("quick-attendance-btn");
    if (quickAttBtn) quickAttBtn.addEventListener("click", () => activateSection("attendance"));

    window.addEventListener("hashchange", () => {
      const hashKey = window.location.hash.replace("#", "").trim();
      if (SECTION_TITLES[hashKey]) activateSection(hashKey, false);
    });

    // Restore tab from URL hash first, then sessionStorage, otherwise dashboard
    const hashSection = window.location.hash.replace("#", "").trim();
    let savedSection = "";
    try {
      savedSection = sessionStorage.getItem(SECTION_STORAGE_KEY) || "";
    } catch {
      savedSection = "";
    }
    const initialSection = SECTION_TITLES[hashSection]
      ? hashSection
      : SECTION_TITLES[savedSection]
        ? savedSection
        : "dashboard";

    activateSection(initialSection, true);
    return activateSection;
  }

  function setupForms() {
    const joinInput = document.getElementById("worker-joining-input");
    if (joinInput && window.AMS_API) joinInput.value = window.AMS_API.todayIso();

    const dateInput = document.getElementById("attendance-date-input");
    if (dateInput && window.AMS_API) {
      dateInput.value = window.AMS_API.todayIso();
      dateInput.addEventListener("change", renderAttendanceList);
    }

    const addWorkerForm = document.getElementById("add-worker-form");
    if (addWorkerForm) {
      addWorkerForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!activeCompany) {
          showToast("Please select a company first.", true);
          return;
        }
        const nameEl = document.getElementById("worker-name-input");
        const mobileEl = document.getElementById("worker-mobile-input");
        try {
          const worker = await window.AMS_API.addWorker({
            companyId: activeCompany.id,
            fullName: nameEl.value,
            mobileNumber: mobileEl.value,
            joiningDate: joinInput.value,
          });
          addWorkerForm.reset();
          if (joinInput) joinInput.value = window.AMS_API.todayIso();
          await renderWorkersTable();
          await renderAttendanceList();
          await refreshDashboardKPIs();
          showToast(`Added worker ${worker.fullName} (${worker.workerId})`);
        } catch (err) {
          showToast(`Could not add worker: ${err.message}`, true);
        }
      });
    }

    const settingsForm = document.getElementById("settings-form");
    const sourceSelect = document.getElementById("data-source-select");
    const urlInput = document.getElementById("apps-script-url-input");
    if (settingsForm && sourceSelect && urlInput && window.AMS_API) {
      const current = window.AMS_API.getSettings();
      sourceSelect.value = current.dataSource;
      urlInput.value = current.appsScriptUrl;

      settingsForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        window.AMS_API.saveSettings({
          dataSource: sourceSelect.value,
          appsScriptUrl: urlInput.value,
        });
        updateDataSourcePill();
        await renderWorkersTable();
        await renderAttendanceList();
        await refreshDashboardKPIs();
        showToast("Settings saved!");
      });
    }

    // Salary & Payroll controls
    const monthInput = document.getElementById("payroll-month-input");
    if (monthInput && window.AMS_API) {
      monthInput.value = window.AMS_API.todayIso().slice(0, 7);
      monthInput.addEventListener("change", renderSalarySection);
    }

    const wageEffInput = document.getElementById("wage-effective-input");
    if (wageEffInput && window.AMS_API) wageEffInput.value = window.AMS_API.todayIso();

    const payDateInput = document.getElementById("payment-date-input");
    if (payDateInput && window.AMS_API) payDateInput.value = window.AMS_API.todayIso();

    const wageForm = document.getElementById("wage-rate-form");
    if (wageForm) {
      wageForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!activeCompany) return;
        const daily = document.getElementById("wage-daily-input").value;
        const half = document.getElementById("wage-halfday-input").value;
        const eff = document.getElementById("wage-effective-input").value;
        try {
          await window.AMS_API.saveWageRate({
            companyId: activeCompany.id,
            companyName: activeCompany.name,
            dailyWageRate: daily,
            halfDayRate: half,
            effectiveFrom: eff,
          });
          await renderSalarySection();
          showToast(`Saved daily wage rate: ₹${daily}/day`);
        } catch (err) {
          showToast(`Failed to save wage rate: ${err.message}`, true);
        }
      });
    }

    const paymentForm = document.getElementById("add-payment-form");
    if (paymentForm) {
      paymentForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!activeCompany) return;
        const workerId = document.getElementById("payment-worker-select").value;
        const type = document.getElementById("payment-type-select").value;
        const amount = document.getElementById("payment-amount-input").value;
        const date = document.getElementById("payment-date-input").value;
        const notes = document.getElementById("payment-notes-input").value;
        try {
          await window.AMS_API.addPayment({
            companyId: activeCompany.id,
            workerId,
            type,
            amount,
            date,
            notes,
          });
          paymentForm.reset();
          if (payDateInput) payDateInput.value = window.AMS_API.todayIso();
          await renderSalarySection();
          showToast(`Recorded ${type} payment of ₹${amount} for ${workerId}`);
        } catch (err) {
          showToast(`Failed to record payment: ${err.message}`, true);
        }
      });
    }

    const savePayrollBtn = document.getElementById("payroll-save-btn");
    if (savePayrollBtn) {
      savePayrollBtn.addEventListener("click", async () => {
        if (!activeCompany) return;
        const month = (monthInput && monthInput.value) || window.AMS_API.todayIso().slice(0, 7);
        savePayrollBtn.disabled = true;
        try {
          await window.AMS_API.savePayroll(activeCompany.id, month);
          showToast(`Saved ${month} payroll snapshot to Google Sheet!`);
        } catch (err) {
          showToast(`Failed to save payroll: ${err.message}`, true);
        } finally {
          savePayrollBtn.disabled = false;
        }
      });
    }

    const exportPayrollBtn = document.getElementById("payroll-export-btn");
    if (exportPayrollBtn) {
      exportPayrollBtn.addEventListener("click", exportPayrollCsv);
    }
  }

  let latestPayroll = null;

  function populatePaymentWorkerDropdown(workers) {
    const sel = document.getElementById("payment-worker-select");
    if (!sel) return;
    const prev = sel.value;
    if (!workers || workers.length === 0) {
      sel.innerHTML = '<option value="">No workers available</option>';
      return;
    }
    sel.innerHTML = workers
      .map(
        (w) =>
          `<option value="${escapeHtml(w.workerId)}">${escapeHtml(w.fullName)} (${escapeHtml(w.workerId)})</option>`
      )
      .join("");
    if (prev && workers.some((w) => w.workerId === prev)) {
      sel.value = prev;
    }
  }

  function formatRupees(val) {
    const num = Number(val) || 0;
    return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  }

  async function renderSalarySection() {
    if (!activeCompany || !window.AMS_API) return;
    const monthInput = document.getElementById("payroll-month-input");
    const month = (monthInput && monthInput.value) || window.AMS_API.todayIso().slice(0, 7);

    const payrollBody = document.getElementById("payroll-table-body");
    const paymentsBody = document.getElementById("payments-table-body");
    if (!payrollBody || !paymentsBody) return;

    try {
      const [payroll, payments] = await Promise.all([
        window.AMS_API.getPayroll(activeCompany.id, month),
        window.AMS_API.getPayments(activeCompany.id, month),
      ]);
      latestPayroll = payroll;

      const dailyInput = document.getElementById("wage-daily-input");
      const halfInput = document.getElementById("wage-halfday-input");
      if (dailyInput && payroll.dailyWageRate > 0) dailyInput.value = payroll.dailyWageRate;
      if (halfInput && payroll.halfDayRate > 0) halfInput.value = payroll.halfDayRate;

      const rows = payroll.rows || [];
      if (rows.length === 0) {
        payrollBody.innerHTML =
          '<tr><td colspan="7" class="empty-cell">No workers found for this company.</td></tr>';
      } else {
        payrollBody.innerHTML = rows
          .map(
            (r) => `
          <tr>
            <td><strong>${escapeHtml(r.fullName || r.workerId)}</strong><br/><span style="font-size:0.75rem;color:#64748b;">${escapeHtml(r.workerId)}</span></td>
            <td>${r.presentDays}</td>
            <td>${r.halfDays}</td>
            <td>${r.absentDays}</td>
            <td><strong>${formatRupees(r.grossSalary)}</strong></td>
            <td>${formatRupees(r.totalPaid)}</td>
            <td style="font-weight:700; color:${r.outstandingBalance > 0 ? "#b45309" : "#15803d"};">${formatRupees(r.outstandingBalance)}</td>
          </tr>`
          )
          .join("");
      }

      const workerNames = new Map(rows.map((r) => [r.workerId, r.fullName]));
      if (payments.length === 0) {
        paymentsBody.innerHTML =
          '<tr><td colspan="6" class="empty-cell">No payments recorded for this month.</td></tr>';
      } else {
        paymentsBody.innerHTML = payments
          .map(
            (p) => `
          <tr>
            <td><strong>${escapeHtml(p.paymentId)}</strong></td>
            <td>${escapeHtml(String(p.date || "").slice(0, 10))}</td>
            <td>${escapeHtml(workerNames.get(p.workerId) || p.workerId)}</td>
            <td><span class="badge-active">${escapeHtml(p.type || "Advance")}</span></td>
            <td><strong>${formatRupees(p.amount)}</strong></td>
            <td>${escapeHtml(p.notes || "—")}</td>
          </tr>`
          )
          .join("");
      }
    } catch (err) {
      payrollBody.innerHTML = `<tr><td colspan="7" class="empty-cell">Could not load payroll (${escapeHtml(err.message)}). Make sure Apps Script is updated.</td></tr>`;
    }
  }

  function exportPayrollCsv() {
    if (!latestPayroll || !latestPayroll.rows || latestPayroll.rows.length === 0) {
      showToast("No payroll data to export.", true);
      return;
    }
    const headers = [
      "Month",
      "Company ID",
      "Worker ID",
      "Worker Name",
      "Present Days",
      "Half Days",
      "Absent Days",
      "Daily Wage",
      "Gross Salary",
      "Total Paid",
      "Balance Due",
    ];
    const lines = [headers.join(",")];
    latestPayroll.rows.forEach((r) => {
      const vals = [
        r.month,
        r.companyId,
        r.workerId,
        `"${String(r.fullName || "").replace(/"/g, '""')}"`,
        r.presentDays,
        r.halfDays,
        r.absentDays,
        r.dailyWageRate,
        r.grossSalary,
        r.totalPaid,
        r.outstandingBalance,
      ];
      lines.push(vals.join(","));
    });
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `AMS_Payroll_${latestPayroll.companyId}_${latestPayroll.month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${a.download}`);
  }

  async function initDashboard() {
    ["topbar-back-btn", "sidebar-back-btn", "notice-back-btn"].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.addEventListener("click", goBackToHomepage);
    });

    const logoutBtn = document.getElementById("sidebar-logout-btn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => window.AMS_AUTH?.logout());
    }

    const drawer = setupMobileDrawer();
    setupSectionNavigation(drawer);
    setupForms();

    const companies = await window.AMS.loadCompanies();
    const selected = resolveSelectedCompany(companies);
    if (selected) {
      activeCompany = selected;
      populateCompanyInfo(selected);
      await Promise.all([
        renderWorkersTable(),
        renderAttendanceList(),
        refreshDashboardKPIs(),
        renderSalarySection(),
      ]);

      window.addEventListener("ams:data-updated", (e) => {
        const detail = e.detail || {};
        if (detail.type === "workers") {
          renderWorkersTable();
          renderAttendanceList();
          refreshDashboardKPIs();
        } else if (detail.type === "attendance") {
          renderAttendanceList();
          refreshDashboardKPIs();
        }
      });
    } else {
      showMissingCompanyState();
    }
  }

  document.addEventListener("DOMContentLoaded", initDashboard);
})();
