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

  const inFlight = new Map();

  function cacheGet(key) {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && Array.isArray(parsed.data) ? parsed.data : null;
    } catch {
      return null;
    }
  }

  function cacheSet(key, data) {
    const prev = localStorage.getItem(key);
    const payload = JSON.stringify({ ts: Date.now(), data });
    try {
      localStorage.setItem(key, payload);
    } catch {
      // ignore quota errors
    }
    return prev !== payload;
  }

  function dedupedFetch(key, fetcher) {
    if (inFlight.has(key)) return inFlight.get(key);
    const p = fetcher().finally(() => inFlight.delete(key));
    inFlight.set(key, p);
    return p;
  }

  async function refreshWorkersFromSheets(companyId, cacheKey) {
    return dedupedFetch(`workers:${companyId}`, async () => {
      const data = await apiGet({ action: "getWorkers", companyId });
      if (data.ok && Array.isArray(data.workers)) {
        const changed = cacheSet(cacheKey, data.workers);
        if (changed) {
          window.dispatchEvent(
            new CustomEvent("ams:data-updated", { detail: { type: "workers", companyId } })
          );
        }
        return data.workers;
      }
      throw new Error("Invalid workers response");
    });
  }

  async function getWorkers(companyId) {
    if (isSheetsActive()) {
      const cacheKey = `ams_cache_workers_v1_${companyId}`;
      const cached = cacheGet(cacheKey);
      if (cached) {
        refreshWorkersFromSheets(companyId, cacheKey).catch((err) => {
          console.warn("[AMS API] Background getWorkers failed:", err);
        });
        return cached;
      }
      try {
        return await refreshWorkersFromSheets(companyId, cacheKey);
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
      const cacheKey = `ams_cache_workers_v1_${clean.companyId}`;
      const cached = cacheGet(cacheKey);
      if (cached) {
        cacheSet(cacheKey, [...cached, data.worker]);
      }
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

  async function refreshAttendanceFromSheets(companyId, targetDate, cacheKey) {
    return dedupedFetch(`attendance:${companyId}:${targetDate}`, async () => {
      const data = await apiGet({ action: "getAttendance", companyId, date: targetDate });
      if (data.ok && Array.isArray(data.records)) {
        const changed = cacheSet(cacheKey, data.records);
        if (changed) {
          window.dispatchEvent(
            new CustomEvent("ams:data-updated", {
              detail: { type: "attendance", companyId, date: targetDate },
            })
          );
        }
        return data.records;
      }
      throw new Error("Invalid attendance response");
    });
  }

  async function getAttendance(companyId, date) {
    const targetDate = date || todayIso();
    if (isSheetsActive()) {
      const cacheKey = `ams_cache_attendance_v1_${companyId}_${targetDate}`;
      const cached = cacheGet(cacheKey);
      if (cached) {
        refreshAttendanceFromSheets(companyId, targetDate, cacheKey).catch((err) => {
          console.warn("[AMS API] Background getAttendance failed:", err);
        });
        return cached;
      }
      try {
        return await refreshAttendanceFromSheets(companyId, targetDate, cacheKey);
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
      const cacheKey = `ams_cache_attendance_v1_${clean.companyId}_${clean.date}`;
      const cached = cacheGet(cacheKey);
      if (cached) {
        const idx = cached.findIndex((r) => r.workerId === clean.workerId);
        if (idx >= 0) {
          cached[idx] = { ...cached[idx], ...data.record };
        } else {
          cached.push(data.record);
        }
        cacheSet(cacheKey, cached);
      }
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
    const [workers, records] = await Promise.all([
      getWorkers(companyId),
      getAttendance(companyId, date || todayIso()),
    ]);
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
