/**
 * AMS – Attendance Management System
 * Admin Login Gate (Phase 2 UI Protection)
 *
 * NOTE: Because GitHub Pages serves static HTML/JS, this client-side gate
 * prevents casual public access. For strict database-level security,
 * enforce authentication inside Google Apps Script (Users tab) as well.
 *
 * Default credentials (change these anytime in auth.js):
 *   Username: admin
 *   Password: admin123
 */

(function () {
  "use strict";

  const AUTH_STORAGE_KEY = "ams_auth_session_v1";
  const DEFAULT_USERNAME = "admin";
  // SHA-256 hash of "admin123"
  const DEFAULT_PASSWORD_HASH =
    "240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9";
  // Fallback plain comparison if crypto.subtle is unavailable (e.g. non-HTTPS local file)
  const FALLBACK_PASS = "admin123";

  function getSession() {
    try {
      const raw = sessionStorage.getItem(AUTH_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSession(username) {
    const payload = {
      username,
      role: "Admin",
      loggedInAt: new Date().toISOString(),
    };
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(payload));
    return payload;
  }

  function logout() {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    window.location.href = "index.html";
  }

  async function sha256Hex(text) {
    if (!window.crypto || !window.crypto.subtle) {
      return null;
    }
    const enc = new TextEncoder().encode(text);
    const buf = await window.crypto.subtle.digest("SHA-256", enc);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  async function verifyCredentials(username, password) {
    if (String(username || "").trim().toLowerCase() !== DEFAULT_USERNAME) {
      return false;
    }
    const hashed = await sha256Hex(String(password || ""));
    if (hashed) {
      return hashed === DEFAULT_PASSWORD_HASH || password === FALLBACK_PASS;
    }
    return password === FALLBACK_PASS;
  }

  function injectStyles() {
    if (document.getElementById("ams-auth-styles")) return;
    const style = document.createElement("style");
    style.id = "ams-auth-styles";
    style.textContent = `
      .ams-auth-overlay {
        position: fixed;
        inset: 0;
        z-index: 9999;
        background: linear-gradient(135deg, #102B4A 0%, #173B63 55%, #1E4E84 100%);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      .ams-auth-card {
        width: 100%;
        max-width: 400px;
        background: #FFFFFF;
        border-radius: 18px;
        padding: 32px 26px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.32);
        text-align: center;
      }
      .ams-auth-badge {
        width: 54px;
        height: 54px;
        margin: 0 auto 14px;
        border-radius: 14px;
        background: #173B63;
        color: #FFFFFF;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .ams-auth-title {
        margin: 0;
        font-size: 1.75rem;
        font-weight: 800;
        letter-spacing: 0.05em;
        color: #173B63;
      }
      .ams-auth-subtitle {
        margin: 6px 0 22px;
        font-size: 0.86rem;
        color: #5B6778;
      }
      .ams-auth-form {
        display: flex;
        flex-direction: column;
        gap: 14px;
        text-align: left;
      }
      .ams-auth-field label {
        display: block;
        font-size: 0.8rem;
        font-weight: 600;
        color: #1F2937;
        margin-bottom: 6px;
      }
      .ams-auth-field input {
        width: 100%;
        padding: 11px 13px;
        border: 1px solid #CBD5E1;
        border-radius: 10px;
        font-family: inherit;
        font-size: 0.95rem;
        color: #1F2937;
        background: #F8FAFC;
      }
      .ams-auth-field input:focus {
        outline: 3px solid rgba(37, 99, 235, 0.25);
        border-color: #2563EB;
        background: #FFFFFF;
      }
      .ams-auth-error {
        margin: 0;
        padding: 9px 12px;
        border-radius: 9px;
        background: #FEF2F2;
        border: 1px solid #FECACA;
        color: #B91C1C;
        font-size: 0.84rem;
        font-weight: 500;
        text-align: center;
      }
      .ams-auth-btn {
        margin-top: 4px;
        width: 100%;
        padding: 12px 16px;
        border: none;
        border-radius: 10px;
        background: #16A34A;
        color: #FFFFFF;
        font-family: inherit;
        font-size: 0.96rem;
        font-weight: 700;
        cursor: pointer;
        transition: background-color 180ms ease;
      }
      .ams-auth-btn:hover {
        background: #15803D;
      }
      .ams-auth-note {
        margin: 16px 0 0;
        font-size: 0.76rem;
        color: #64748B;
      }
      .ams-logout-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 8px 13px;
        border-radius: 9px;
        border: 1px solid #FECACA;
        background: #FEF2F2;
        color: #B91C1C;
        font-family: inherit;
        font-size: 0.82rem;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
      }
      .ams-logout-btn:hover {
        background: #FEE2E2;
      }
      body.ams-locked {
        overflow: hidden !important;
      }
      body.ams-locked > *:not(#ams-auth-overlay) {
        visibility: hidden;
      }
    `;
    document.head.appendChild(style);
  }

  function renderLoginOverlay() {
    injectStyles();
    document.body.classList.add("ams-locked");

    const overlay = document.createElement("div");
    overlay.id = "ams-auth-overlay";
    overlay.className = "ams-auth-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "ams-auth-title");

    overlay.innerHTML = `
      <div class="ams-auth-card">
        <div class="ams-auth-badge" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
        </div>
        <h2 id="ams-auth-title" class="ams-auth-title">AMS</h2>
        <p class="ams-auth-subtitle">Admin Sign In &mdash; Attendance Management System</p>

        <form id="ams-login-form" class="ams-auth-form" autocomplete="on">
          <div class="ams-auth-field">
            <label for="ams-username-input">Admin Username</label>
            <input type="text" id="ams-username-input" name="username" placeholder="Enter username" required autofocus />
          </div>
          <div class="ams-auth-field">
            <label for="ams-password-input">Password</label>
            <input type="password" id="ams-password-input" name="password" placeholder="Enter password" required />
          </div>
          <p id="ams-auth-error" class="ams-auth-error" hidden>Invalid username or password.</p>
          <button type="submit" id="ams-login-submit" class="ams-auth-btn">Sign In</button>
        </form>
        <p class="ams-auth-note">Authorized administrators only.</p>
      </div>
    `;

    document.body.appendChild(overlay);

    const form = overlay.querySelector("#ams-login-form");
    const errEl = overlay.querySelector("#ams-auth-error");
    const userInput = overlay.querySelector("#ams-username-input");
    const passInput = overlay.querySelector("#ams-password-input");

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errEl.hidden = true;
      const ok = await verifyCredentials(userInput.value, passInput.value);
      if (ok) {
        saveSession(userInput.value.trim());
        document.body.classList.remove("ams-locked");
        overlay.remove();
      } else {
        errEl.hidden = false;
        passInput.value = "";
        passInput.focus();
      }
    });
  }

  function requireAuth() {
    injectStyles();
    if (!getSession()) {
      renderLoginOverlay();
    }
  }

  // Expose helper
  window.AMS_AUTH = {
    getSession,
    logout,
    requireAuth,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", requireAuth);
  } else {
    requireAuth();
  }
})();
