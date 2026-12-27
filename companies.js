/**
 * AMS - Attendance Management System
 * Company Configuration & Data Layer
 *
 * All company records live here instead of being hardcoded in HTML.
 * In Phase 2+, switch DATA_SOURCE to "sheets" and set APPS_SCRIPT_URL
 * to load live data from your Google Apps Script Web App endpoint.
 */

const AMS_CONFIG = {
  appName: "AMS",
  appFullName: "Attendance Management System",
  dataSource: "sheets", // "local" | "sheets"
    appsScriptUrl: "https://script.google.com/macros/s/AKfycbxQ_zggSmWYkS-kz9Qdb0uImZJkjV_kiXN0VrFNmGIA7swWH_C0JLmmrmLvsIV2oUaVfg/exec",
  storageKey: "ams_selected_company",
};

/**
 * Sample company data for Phase 1.
 * Mirrors the planned Google Sheets "Companies" sheet structure.
 */
const DEFAULT_COMPANIES = [
  {
    id: "COMP001",
    name: "Company 1",
    location: "",
    dailyWageRate: null,
    status: "active",
  },
  {
    id: "COMP002",
    name: "Company 2",
    location: "",
    dailyWageRate: null,
    status: "active",
  },
  {
    id: "COMP003",
    name: "Company 3",
    location: "",
    dailyWageRate: null,
    status: "active",
  },
  {
    id: "COMP004",
    name: "Company 4",
    location: "",
    dailyWageRate: null,
    status: "active",
  },
  {
    id: "COMP005",
    name: "Company 5",
    location: "",
    dailyWageRate: null,
    status: "active",
  },
  {
    id: "COMP006",
    name: "Company 6",
    location: "",
    dailyWageRate: null,
    status: "active",
  },
];

/**
 * Loads the list of companies from the configured source.
 * Falls back to local sample data if Google Sheets is not configured yet.
 *
 * @returns {Promise<Array<{id: string, name: string, location?: string, dailyWageRate?: number|null, status?: string}>>}
 */
const COMPANIES_CACHE_KEY = "ams_cache_companies_v1";
let companiesInFlight = null;

async function fetchCompaniesFromSheets(effectiveUrl) {
  if (companiesInFlight) return companiesInFlight;
  companiesInFlight = (async () => {
    try {
      const response = await fetch(`${effectiveUrl}?action=getCompanies`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        throw new Error(`Failed to fetch companies (${response.status})`);
      }
      const payload = await response.json();
      if (Array.isArray(payload.companies) && payload.companies.length > 0) {
        try {
          const prev = localStorage.getItem(COMPANIES_CACHE_KEY);
          const next = JSON.stringify(payload.companies);
          localStorage.setItem(COMPANIES_CACHE_KEY, next);
          if (prev !== next) {
            window.dispatchEvent(new CustomEvent("ams:data-updated", { detail: { type: "companies" } }));
          }
        } catch {
          // ignore storage errors
        }
        return payload.companies;
      }
      throw new Error("Unexpected response format from Google Sheets API");
    } finally {
      companiesInFlight = null;
    }
  })();
  return companiesInFlight;
}

async function loadCompanies() {
  let effectiveSource = AMS_CONFIG.dataSource;
  let effectiveUrl = AMS_CONFIG.appsScriptUrl;
  try {
    const saved = JSON.parse(localStorage.getItem("ams_runtime_settings_v1") || "{}");
    if (saved.dataSource) effectiveSource = saved.dataSource;
    if (saved.appsScriptUrl) effectiveUrl = saved.appsScriptUrl;
  } catch {
    // ignore storage errors
  }

  if (effectiveSource === "sheets" && effectiveUrl) {
    let cached = null;
    try {
      const raw = localStorage.getItem(COMPANIES_CACHE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed) && parsed.length > 0) cached = parsed;
    } catch {
      // ignore cache parse errors
    }

    if (cached) {
      fetchCompaniesFromSheets(effectiveUrl).catch((err) => {
        console.warn("[AMS] Background company refresh failed:", err.message);
      });
      return cached;
    }

    try {
      return await fetchCompaniesFromSheets(effectiveUrl);
    } catch (error) {
      console.warn("[AMS] Falling back to local company data:", error.message);
    }
  }

  return [...DEFAULT_COMPANIES];
}

/**
 * Finds a company record by its unique company ID.
 *
 * @param {Array} companies
 * @param {string} companyId
 * @returns {Object|null}
 */
function findCompanyById(companies, companyId) {
  return companies.find((company) => company.id === companyId) || null;
}

/**
 * Saves the selected company object into sessionStorage.
 *
 * @param {Object} company
 */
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

/**
 * Reads the currently selected company from sessionStorage.
 *
 * @returns {Object|null}
 */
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

/**
 * Clears the stored company selection.
 */
function clearSelectedCompany() {
  sessionStorage.removeItem(AMS_CONFIG.storageKey);
}

// Expose helpers cleanly on window for plain script usage across pages.
window.AMS = {
  config: AMS_CONFIG,
  defaultCompanies: DEFAULT_COMPANIES,
  loadCompanies,
  findCompanyById,
  saveSelectedCompany,
  getSelectedCompany,
  clearSelectedCompany,
};
