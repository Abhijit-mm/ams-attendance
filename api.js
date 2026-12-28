/**
 * AMS – Attendance Management System
 * API Layer (Supabase Backend with SWR Cache + Local Fallback)
 */

(function () {
  "use strict";

  const WORKERS_KEY = "ams_local_workers_v1";
  const ATTENDANCE_KEY = "ams_local_attendance_v1";
  const WAGE_RATES_KEY = "ams_local_wagerates_v1";
  const PAYMENTS_KEY = "ams_local_payments_v1";
  const SETTINGS_KEY = "ams_runtime_settings_v1";

  const SB_URL = () => String(window.AMS?.config?.supabaseUrl || "https://pjecxhtsrfzwunuwmpjm.supabase.co").trim();
  const SB_KEY = () => String(window.AMS?.config?.supabaseAnonKey || "sb_publishable_sGgLGdd38jLNPsUhbe7zeg_GF4tiiBy").trim();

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
    return {
      dataSource: window.AMS?.config?.dataSource || "supabase",
      supabaseUrl: SB_URL(),
      appsScriptUrl: window.AMS?.config?.appsScriptUrl || "",
    };
  }

  function saveSettings(next) {
    writeJson(SETTINGS_KEY, next || {});
    return getSettings();
  }

  function isSupabaseActive() {
    return Boolean(SB_URL() && SB_KEY() && getSettings().dataSource === "supabase");
  }

  // Kept for dashboard UI status pill compatibility
  function isSheetsActive() {
    return isSupabaseActive();
  }

  function todayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function nowTime() {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  }

  async function sbFetch(path, options = {}) {
    const res = await fetch(`${SB_URL()}/rest/v1/${path}`, {
      ...options,
      headers: {
        apikey: SB_KEY(),
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Supabase HTTP ${res.status}${errText ? `: ${errText.slice(0, 120)}` : ""}`);
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  function mapWorker(r) {
    return {
      workerId: r.worker_id || r.workerId || "",
      fullName: r.full_name || r.fullName || "",
      mobileNumber: r.mobile_number || r.mobileNumber || "",
      companyId: r.company_id || r.companyId || "",
      joiningDate: String(r.joining_date || r.joiningDate || "").slice(0, 10),
      status: r.status || "Active",
      photoUrl: r.photo_url || r.photoUrl || "",
    };
  }

  function mapAttendance(r) {
    return {
      attendanceId: r.attendance_id || r.attendanceId || "",
      date: String(r.date || "").slice(0, 10),
      companyId: r.company_id || r.companyId || "",
      workerId: r.worker_id || r.workerId || "",
      timeIn: r.time_in || r.timeIn || "",
      timeOut: r.time_out || r.timeOut || "",
      selfieInUrl: r.selfie_in_url || r.selfieInUrl || "",
      selfieOutUrl: r.selfie_out_url || r.selfieOutUrl || "",
      gpsIn: r.gps_in || r.gpsIn || "",
      gpsOut: r.gps_out || r.gpsOut || "",
      status: r.status || "Present",
    };
  }

  function mapPayment(r) {
    return {
      paymentId: r.payment_id || r.paymentId || "",
      date: String(r.date || "").slice(0, 10),
      companyId: r.company_id || r.companyId || "",
      workerId: r.worker_id || r.workerId || "",
      type: r.type || "Advance",
      amount: Number(r.amount) || 0,
      notes: r.notes || "",
    };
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

  // ---------------- WORKERS ----------------

  async function refreshWorkers(companyId, cacheKey) {
    return dedupedFetch(`workers:${companyId}`, async () => {
      const rows = await sbFetch(
        `workers?company_id=eq.${encodeURIComponent(companyId)}&order=worker_id.asc`
      );
      const workers = (rows || []).map(mapWorker);
      const changed = cacheSet(cacheKey, workers);
      if (changed) {
        window.dispatchEvent(
          new CustomEvent("ams:data-updated", { detail: { type: "workers", companyId } })
        );
      }
      return workers;
    });
  }

  async function getWorkers(companyId) {
    if (isSupabaseActive()) {
      const cacheKey = `ams_cache_workers_v2_${companyId}`;
      const cached = cacheGet(cacheKey);
      if (cached) {
        refreshWorkers(companyId, cacheKey).catch((err) =>
          console.warn("[AMS API] Background getWorkers failed:", err)
        );
        return cached;
      }
      return await refreshWorkers(companyId, cacheKey);
    }
    return readJson(WORKERS_KEY, []).filter((w) => w.companyId === companyId);
  }

  async function addWorker(worker) {
    const clean = {
      fullName: String(worker.fullName || "").trim(),
      mobileNumber: String(worker.mobileNumber || "").replace(/\D/g, "").slice(-10),
      companyId: worker.companyId,
      joiningDate: worker.joiningDate || todayIso(),
      status: worker.status || "Active",
      photoUrl: "",
    };

    if (isSupabaseActive()) {
      const nextId = await sbFetch("rpc/ams_next_id", {
        method: "POST",
        body: JSON.stringify({ p_table: "workers", p_col: "worker_id", p_prefix: "WRK" }),
      });
      const workerId = typeof nextId === "string" ? nextId : `WRK${Date.now().toString().slice(-4)}`;
      const inserted = await sbFetch("workers", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          worker_id: workerId,
          full_name: clean.fullName,
          mobile_number: clean.mobileNumber,
          company_id: clean.companyId,
          joining_date: clean.joiningDate,
          status: clean.status,
          photo_url: "",
        }),
      });
      const created = mapWorker(Array.isArray(inserted) ? inserted[0] : { worker_id: workerId, ...clean });
      const cacheKey = `ams_cache_workers_v2_${clean.companyId}`;
      const cached = cacheGet(cacheKey);
      if (cached) cacheSet(cacheKey, [...cached, created]);
      return created;
    }

    const all = readJson(WORKERS_KEY, []);
    const created = { workerId: "WRK" + String(all.length + 1).padStart(3, "0"), ...clean };
    all.push(created);
    writeJson(WORKERS_KEY, all);
    return created;
  }

  async function updateWorkerStatus(workerId, companyId, status) {
    if (isSupabaseActive()) {
      await sbFetch(`workers?worker_id=eq.${encodeURIComponent(workerId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      const cacheKey = `ams_cache_workers_v2_${companyId}`;
      const cached = cacheGet(cacheKey);
      if (cached) {
        cacheSet(
          cacheKey,
          cached.map((w) => (w.workerId === workerId ? { ...w, status } : w))
        );
      }
      return { workerId, companyId, status };
    }

    const all = readJson(WORKERS_KEY, []);
    const target = all.find((w) => w.workerId === workerId && w.companyId === companyId);
    if (!target) return null;
    target.status = status;
    writeJson(WORKERS_KEY, all);
    return target;
  }

  async function toggleWorkerStatus(workerId, companyId, currentStatus) {
    const nextStatus = currentStatus === "Active" ? "Inactive" : "Active";
    return updateWorkerStatus(workerId, companyId, nextStatus);
  }

  // ---------------- ATTENDANCE ----------------

  async function refreshAttendance(companyId, targetDate, cacheKey) {
    return dedupedFetch(`attendance:${companyId}:${targetDate}`, async () => {
      const rows = await sbFetch(
        `attendance?company_id=eq.${encodeURIComponent(companyId)}&date=eq.${encodeURIComponent(targetDate)}&order=attendance_id.asc`
      );
      const records = (rows || []).map(mapAttendance);
      const changed = cacheSet(cacheKey, records);
      if (changed) {
        window.dispatchEvent(
          new CustomEvent("ams:data-updated", {
            detail: { type: "attendance", companyId, date: targetDate },
          })
        );
      }
      return records;
    });
  }

  async function getAttendance(companyId, date) {
    const targetDate = date || todayIso();
    if (isSupabaseActive()) {
      const cacheKey = `ams_cache_attendance_v2_${companyId}_${targetDate}`;
      const cached = cacheGet(cacheKey);
      if (cached) {
        refreshAttendance(companyId, targetDate, cacheKey).catch((err) =>
          console.warn("[AMS API] Background getAttendance failed:", err)
        );
        return cached;
      }
      return await refreshAttendance(companyId, targetDate, cacheKey);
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
      selfieInUrl: record.selfieInUrl || "",
      selfieOutUrl: record.selfieOutUrl || "",
      status: record.status || "Present",
    };

    if (isSupabaseActive()) {
      const data = await sbFetch("rpc/mark_attendance", {
        method: "POST",
        body: JSON.stringify({
          p_company_id: clean.companyId,
          p_worker_id: clean.workerId,
          p_date: clean.date,
          p_time_in: clean.timeIn,
          p_time_out: clean.timeOut,
          p_selfie_in_url: clean.selfieInUrl,
          p_selfie_out_url: clean.selfieOutUrl,
          p_gps_in: clean.gpsIn,
          p_gps_out: clean.gpsOut,
          p_status: clean.status,
        }),
      });
      if (!data || !data.ok) throw new Error((data && data.error) || "Failed to save attendance");
      const saved = mapAttendance(data.record);
      const cacheKey = `ams_cache_attendance_v2_${clean.companyId}_${clean.date}`;
      const cached = cacheGet(cacheKey);
      if (cached) {
        const idx = cached.findIndex((r) => r.workerId === clean.workerId);
        if (idx >= 0) cached[idx] = { ...cached[idx], ...saved };
        else cached.push(saved);
        cacheSet(cacheKey, cached);
      }
      return saved;
    }

    const all = readJson(ATTENDANCE_KEY, []);
    const created = { attendanceId: "ATT" + String(all.length + 1).padStart(3, "0"), ...clean };
    all.push(created);
    writeJson(ATTENDANCE_KEY, all);
    return created;
  }

  // ---------------- SALARY, WAGE RATES & PAYMENTS ----------------

  async function saveWageRate(rate) {
    const daily = Number(rate.dailyWageRate) || 0;
    const half =
      rate.halfDayRate !== undefined && rate.halfDayRate !== ""
        ? Number(rate.halfDayRate)
        : Math.round((daily / 2) * 100) / 100;
    const eff = rate.effectiveFrom || todayIso();

    if (isSupabaseActive()) {
      const data = await sbFetch("rpc/save_wage_rate", {
        method: "POST",
        body: JSON.stringify({
          p_company_id: rate.companyId,
          p_company_name: rate.companyName || "",
          p_daily_wage: daily,
          p_half_day_rate: half,
          p_effective_from: eff,
        }),
      });
      if (!data || !data.ok) throw new Error((data && data.error) || "Failed to save wage rate");
      return data.rate;
    }

    const all = readJson(WAGE_RATES_KEY, []);
    const item = { companyId: rate.companyId, companyName: rate.companyName, dailyWageRate: daily, halfDayRate: half, effectiveFrom: eff };
    all.push(item);
    writeJson(WAGE_RATES_KEY, all);
    return item;
  }

  async function getPayments(companyId, month) {
    const targetMonth = month || todayIso().slice(0, 7);
    if (isSupabaseActive()) {
      const start = `${targetMonth}-01`;
      const [y, m] = targetMonth.split("-").map(Number);
      const nextY = m === 12 ? y + 1 : y;
      const nextM = m === 12 ? 1 : m + 1;
      const end = `${nextY}-${String(nextM).padStart(2, "0")}-01`;
      const rows = await sbFetch(
        `payments?company_id=eq.${encodeURIComponent(companyId)}&date=gte.${start}&date=lt.${end}&order=date.desc,payment_id.desc`
      );
      return (rows || []).map(mapPayment);
    }
    return readJson(PAYMENTS_KEY, [])
      .filter((p) => p.companyId === companyId && String(p.date || "").slice(0, 7) === targetMonth)
      .reverse();
  }

  async function addPayment(payment) {
    const clean = {
      date: payment.date || todayIso(),
      companyId: payment.companyId,
      workerId: payment.workerId,
      type: payment.type || "Advance",
      amount: Number(payment.amount) || 0,
      notes: String(payment.notes || "").trim(),
    };

    if (isSupabaseActive()) {
      const nextId = await sbFetch("rpc/ams_next_id", {
        method: "POST",
        body: JSON.stringify({ p_table: "payments", p_col: "payment_id", p_prefix: "PAY" }),
      });
      const paymentId = typeof nextId === "string" ? nextId : `PAY${Date.now().toString().slice(-4)}`;
      const inserted = await sbFetch("payments", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          payment_id: paymentId,
          date: clean.date,
          company_id: clean.companyId,
          worker_id: clean.workerId,
          type: clean.type,
          amount: clean.amount,
          notes: clean.notes,
        }),
      });
      return mapPayment(Array.isArray(inserted) ? inserted[0] : { payment_id: paymentId, ...clean });
    }

    const all = readJson(PAYMENTS_KEY, []);
    const created = { paymentId: "PAY" + String(all.length + 1).padStart(3, "0"), ...clean };
    all.push(created);
    writeJson(PAYMENTS_KEY, all);
    return created;
  }

  async function getPayroll(companyId, month) {
    const targetMonth = month || todayIso().slice(0, 7);
    if (isSupabaseActive()) {
      const data = await sbFetch("rpc/get_monthly_payroll", {
        method: "POST",
        body: JSON.stringify({ p_company_id: companyId, p_month: targetMonth }),
      });
      if (data && data.ok && data.payroll) return data.payroll;
    }
    return { month: targetMonth, companyId, dailyWageRate: 0, halfDayRate: 0, effectiveFrom: "", rows: [] };
  }

  async function savePayroll(companyId, month) {
    const targetMonth = month || todayIso().slice(0, 7);
    const payroll = await getPayroll(companyId, targetMonth);
    if (isSupabaseActive() && payroll.rows && payroll.rows.length > 0) {
      const payload = payroll.rows.map((r) => ({
        month: r.month,
        company_id: r.companyId,
        worker_id: r.workerId,
        present_days: r.presentDays,
        half_days: r.halfDays,
        absent_days: r.absentDays,
        gross_salary: r.grossSalary,
        total_paid: r.totalPaid,
        outstanding_balance: r.outstandingBalance,
      }));
      await sbFetch("payroll?on_conflict=month,company_id,worker_id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify(payload),
      });
    }
    return payroll;
  }

  async function getSummary(companyId, date) {
    const [workers, records] = await Promise.all([
      getWorkers(companyId),
      getAttendance(companyId, date || todayIso()),
    ]);
    const byWorker = new Map();
    records.forEach((r) => byWorker.set(r.workerId, r));
    const unique = Array.from(byWorker.values());
    return {
      totalWorkers: workers.length,
      activeWorkers: workers.filter((w) => (w.status || "Active") === "Active").length,
      pendingWorkers: workers.filter((w) => w.status === "Pending").length,
      presentToday: unique.filter((r) => r.status === "Present").length,
      halfDayToday: unique.filter((r) => r.status === "Half-Day").length,
      absentToday: unique.filter((r) => r.status === "Absent").length,
    };
  }

  window.AMS_API = {
    getSettings,
    saveSettings,
    isSheetsActive,
    isSupabaseActive,
    todayIso,
    nowTime,
    getWorkers,
    addWorker,
    updateWorkerStatus,
    toggleWorkerStatus,
    getAttendance,
    saveAttendance,
    saveWageRate,
    getPayments,
    addPayment,
    getPayroll,
    savePayroll,
    getSummary,
  };
})();
