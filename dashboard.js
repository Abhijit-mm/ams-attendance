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
    if (window.AMS_API.isSheetsActive()) {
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
    set("kpi-active-workers", `${summary.activeWorkers} active`);
    set("kpi-present-today", summary.presentToday);
    set("kpi-halfday-today", summary.halfDayToday);
    set("kpi-absent-today", summary.absentToday);
  }

  async function renderWorkersTable() {
    if (!activeCompany || !window.AMS_API) return;
    const tbody = document.getElementById("workers-table-body");
    if (!tbody) return;

    const workers = await window.AMS_API.getWorkers(activeCompany.id);
    if (workers.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="empty-cell">No workers added yet. Use the form above to add your first worker.</td></tr>';
      return;
    }

    tbody.innerHTML = workers
      .map(
        (w) => `
      <tr>
        <td><strong>${escapeHtml(w.workerId)}</strong></td>
        <td>${escapeHtml(w.fullName)}</td>
        <td>${escapeHtml(w.mobileNumber)}</td>
        <td>${escapeHtml(w.joiningDate || "—")}</td>
        <td><span class="${w.status === "Inactive" ? "badge-inactive" : "badge-active"}">${escapeHtml(w.status || "Active")}</span></td>
        <td>
          <button type="button" class="outline-btn" data-toggle-worker="${escapeHtml(w.workerId)}">
            ${w.status === "Inactive" ? "Activate" : "Deactivate"}
          </button>
        </td>
      </tr>`
      )
      .join("");

    tbody.querySelectorAll("[data-toggle-worker]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-toggle-worker");
        await window.AMS_API.toggleWorkerStatus(id, activeCompany.id);
        await renderWorkersTable();
        await renderAttendanceList();
        await refreshDashboardKPIs();
        showToast(`Updated status for ${id}`);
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
    const workers = allWorkers.filter((w) => w.status !== "Inactive");
    const recMap = new Map(records.map((r) => [r.workerId, r]));

    if (workers.length === 0) {
      container.innerHTML =
        '<div class="empty-state">Add active workers in the <strong>Workers</strong> tab first to start marking attendance.</div>';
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
              ${rec.gpsIn ? `(${escapeHtml(rec.gpsIn)})` : ""}
              &nbsp;|&nbsp;
              OUT: <strong>${escapeHtml(rec.timeOut || "—")}</strong>
              ${rec.gpsOut ? `(${escapeHtml(rec.gpsOut)})` : ""}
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
