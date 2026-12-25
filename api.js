/**
 * AMS – Attendance Management System
 * Phase 2 API Layer (Supports Local Demo Mode + Google Apps Script Backend)
 */

(function () {
  "use strict";

  const WORKERS_KEY = "ams_local_workers_v1";
  const ATTENDANCE_KEY = "ams_local_attendance_v1";
  const SETTINGS_KEY = "ams_runtime_settings_v1";

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function getSettings() {
    const saved = readJson(SETTINGS_KEY, {});
    return {
      dataSource: saved.dataSource || (window.AMS?.config?.dataSource ?? "local"),
      appsScriptUrl: saved.appsScriptUrl || (window.AMS?.config?.appsScriptUrl ?? ""),
    };
  }

  function saveSettings(next) {
    const merged = {
      dataSource: next.dataSource === "sheets" ? "sheets" : "local",
      appsScriptUrl: String(next.appsScriptUrl || "").trim(),
    };
    writeJson(SETTINGS_KEY, merged);
    return merged;
  }

  function isSheetsActive() {
    const s = getSettings();
    return s.dataSource === "sheets" && /^https:\/\/script\.google\.com\//.test(s.appsScriptUrl);
  }

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function nowTime() {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  }

  async function apiGet(params) {
    const { appsScriptUrl } = getSettings();
    const qs = new URLSearchParams(params).toString();
    const res = await fetch(`${appsScriptUrl}?${qs}`, { method: "GET" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function apiPost(payload) {
    const { appsScriptUrl } = getSettings();
    const res = await fetch(appsScriptUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function getWorkers(companyId) {
    if (isSheetsActive()) {
      try {
        const data = await apiGet({ action: "getWorkers", companyId });
        if (data.ok && Array.isArray(data.workers)) return data.workers;
      } catch (err) {
        console.warn("[AMS API] Sheets getWorkers failed, falling back to local:", err);
      }
    }
    return readJson(WORKERS_KEY, []).filter((w) => w.companyId === companyId);
  }

  async function addWorker(worker) {
    const clean = {
      fullName: String(worker.fullName || "").trim(),
      mobileNumber: String(worker.mobileNumber || "").trim(),
      companyId: worker.companyId,
      joiningDate: worker.joiningDate || todayIso(),
      status: worker.status || "Active",
      photoUrl: "",
    };

    if (isSheetsActive()) {
      const data = await apiPost({ action: "addWorker", worker: clean });
      if (!data.ok) throw new Error(data.error || "Failed to save worker");
      return data.worker;
    }

    const all = readJson(WORKERS_KEY, []);
    const workerId = "WRK" + String(all.length + 1).padStart(3, "0");
    const created = { workerId, ...clean };
    all.push(created);
    writeJson(WORKERS_KEY, all);
    return created;
  }

  async function toggleWorkerStatus(workerId, companyId) {
    const all = readJson(WORKERS_KEY, []);
    const target = all.find((w) => w.workerId === workerId && w.companyId === companyId);
    if (!target) return null;
    target.status = target.status === "Active" ? "Inactive" : "Active";
    writeJson(WORKERS_KEY, all);
    return target;
  }

  async function getAttendance(companyId, date) {
    const targetDate = date || todayIso();
    if (isSheetsActive()) {
      try {
        const data = await apiGet({ action: "getAttendance", companyId, date: targetDate });
        if (data.ok && Array.isArray(data.records)) return data.records;
      } catch (err) {
        console.warn("[AMS API] Sheets getAttendance failed, falling back to local:", err);
      }
    }
    return readJson(ATTENDANCE_KEY, []).filter(
      (r) => r.companyId === companyId && r.date === targetDate
    );
  }

  async function saveAttendance(record) {
    const clean = {
      date: record.date || todayIso(),
      companyId: record.companyId,
      workerId: record.workerId,
      timeIn: record.timeIn || "",
      timeOut: record.timeOut || "",
      gpsIn: record.gpsIn || "",
      gpsOut: record.gpsOut || "",
      selfieInData: record.selfieInData || "",
      selfieOutData: record.selfieOutData || "",
      status: record.status || "Present",
    };

    if (isSheetsActive()) {
      const data = await apiPost({ action: "markAttendance", record: clean });
      if (!data.ok) throw new Error(data.error || "Failed to save attendance");
      return data.record;
    }

    const all = readJson(ATTENDANCE_KEY, []);
    const existingIdx = all.findIndex(
      (r) =>
        r.companyId === clean.companyId &&
        r.workerId === clean.workerId &&
        r.date === clean.date
    );

    if (existingIdx >= 0) {
      all[existingIdx] = {
        ...all[existingIdx],
        ...clean,
        // Keep previous IN data if updating only OUT or status
        timeIn: clean.timeIn || all[existingIdx].timeIn,
        timeOut: clean.timeOut || all[existingIdx].timeOut,
        gpsIn: clean.gpsIn || all[existingIdx].gpsIn,
        gpsOut: clean.gpsOut || all[existingIdx].gpsOut,
        selfieInData: clean.selfieInData || all[existingIdx].selfieInData,
        selfieOutData: clean.selfieOutData || all[existingIdx].selfieOutData,
      };
      writeJson(ATTENDANCE_KEY, all);
      return all[existingIdx];
    }

    const created = {
      attendanceId: "ATT" + String(all.length + 1).padStart(3, "0"),
      ...clean,
    };
    all.push(created);
    writeJson(ATTENDANCE_KEY, all);
    return created;
  }

  async function getSummary(companyId, date) {
    const workers = await getWorkers(companyId);
    const records = await getAttendance(companyId, date || todayIso());
    return {
      totalWorkers: workers.length,
      activeWorkers: workers.filter((w) => w.status !== "Inactive").length,
      presentToday: records.filter((r) => r.status === "Present").length,
      halfDayToday: records.filter((r) => r.status === "Half-Day").length,
      absentToday: records.filter((r) => r.status === "Absent").length,
    };
  }

  window.AMS_API = {
    getSettings,
    saveSettings,
    isSheetsActive,
    todayIso,
    nowTime,
    getWorkers,
    addWorker,
    toggleWorkerStatus,
    getAttendance,
    saveAttendance,
    getSummary,
  };
})();
