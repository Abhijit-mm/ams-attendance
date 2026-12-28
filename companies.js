/**
 * AMS - Attendance Management System
 * Company Configuration & Data Layer (Supabase Backend)
 */

const AMS_CONFIG = {
  appName: "AMS",
  appFullName: "Attendance Management System",
  dataSource: "supabase", // "supabase" | "sheets" | "local"
  supabaseUrl: "https://pjecxhtsrfzwunuwmpjm.supabase.co",
  supabaseAnonKey: "sb_publishable_sGgLGdd38jLNPsUhbe7zeg_GF4tiiBy",
  appsScriptUrl: "https://script.google.com/macros/s/AKfycbxQ_zggSmWYkS-kz9Qdb0uImZJkjV_kiXN0VrFNmGIA7swWH_C0JLmmrmLvsIV2oUaVfg/exec",
  storageKey: "ams_selected_company",
};

const DEFAULT_COMPANIES = [
  { id: "COMP001", name: "LNGRP", location: "", dailyWageRate: 500, status: "active" },
  { id: "COMP002", name: "Company 2", location: "", dailyWageRate: null, status: "active" },
  { id: "COMP003", name: "Company 3", location: "", dailyWageRate: null, status: "active" },
  { id: "COMP004", name: "Company 4", location: "", dailyWageRate: null, status: "active" },
  { id: "COMP005", name: "Company 5", location: "", dailyWageRate: null, status: "active" },
  { id: "COMP006", name: "Company 6", location: "", dailyWageRate: null, status: "active" },
];

const COMPANIES_CACHE_KEY = "ams_cache_companies_v2";
let companiesInFlight = null;

function mapCompanyRow(row) {
  return {
    id: row.id || "",
    name: row.name || "",
    location: row.location || "",
    gpsLat: row.gps_lat ?? row.gpsLat ?? null,
    gpsLng: row.gps_lng ?? row.gpsLng ?? null,
    gpsRadius: row.gps_radius ?? row.gpsRadius ?? 200,
    dailyWageRate: row.daily_wage_rate ?? row.dailyWageRate ?? null,
    status: row.status || "active",
  };
}

async function fetchCompaniesFromSupabase() {
  if (companiesInFlight) return companiesInFlight;
  companiesInFlight = (async () => {
    try {
      const response = await fetch(
        `${AMS_CONFIG.supabaseUrl}/rest/v1/companies?select=*&order=id.asc`,
        {
          method: "GET",
          headers: {
            apikey: AMS_CONFIG.supabaseAnonKey,
            Accept: "application/json",
          },
        }
      );
      if (!response.ok) {
        throw new Error(`Supabase companies error (${response.status})`);
      }
      const rows = await response.json();
      if (Array.isArray(rows) && rows.length > 0) {
        const mapped = rows.map(mapCompanyRow);
        try {
          const prev = localStorage.getItem(COMPANIES_CACHE_KEY);
          const next = JSON.stringify(mapped);
          localStorage.setItem(COMPANIES_CACHE_KEY, next);
          if (prev !== next) {
            window.dispatchEvent(new CustomEvent("ams:data-updated", { detail: { type: "companies" } }));
          }
        } catch {
          // ignore storage errors
        }
        return mapped;
      }
      throw new Error("No companies found in Supabase");
    } finally {
      companiesInFlight = null;
    }
  })();
  return companiesInFlight;
}

async function loadCompanies() {
  if (AMS_CONFIG.dataSource === "supabase" && AMS_CONFIG.supabaseUrl && AMS_CONFIG.supabaseAnonKey) {
    let cached = null;
    try {
      const raw = localStorage.getItem(COMPANIES_CACHE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed) && parsed.length > 0) cached = parsed;
    } catch {
      // ignore cache parse errors
    }

    if (cached) {
      fetchCompaniesFromSupabase().catch((err) => {
        console.warn("[AMS] Background Supabase company refresh failed:", err.message);
      });
      return cached;
    }

    try {
      return await fetchCompaniesFromSupabase();
    } catch (error) {
      console.warn("[AMS] Falling back to local company data:", error.message);
    }
  }

  return [...DEFAULT_COMPANIES];
}

function findCompanyById(companies, companyId) {
  return companies.find((company) => company.id === companyId) || null;
}

function saveSelectedCompany(company) {
  const payload = {
    id: company.id,
    name: company.name,
    location: company.location || "",
    dailyWageRate: company.dailyWageRate ?? null,
    selectedAt: new Date().toISOString(),
  };
  sessionStorage.setItem(AMS_CONFIG.storageKey, JSON.stringify(payload));
}

function getSelectedCompany() {
  try {
    const raw = sessionStorage.getItem(AMS_CONFIG.storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.id && parsed.name) {
      return parsed;
    }
  } catch (error) {
    console.warn("[AMS] Could not parse stored company selection:", error);
  }
  return null;
}

function clearSelectedCompany() {
  sessionStorage.removeItem(AMS_CONFIG.storageKey);
}

window.AMS = {
  config: AMS_CONFIG,
  defaultCompanies: DEFAULT_COMPANIES,
  loadCompanies,
  findCompanyById,
  saveSelectedCompany,
  getSelectedCompany,
  clearSelectedCompany,
};
