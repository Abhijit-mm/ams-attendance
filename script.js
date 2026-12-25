/**
 * AMS – Attendance Management System
 * Homepage Logic: Dynamic Company Card Rendering & Selection
 */

(function () {
  "use strict";

  const BUILDING_ICON_SVG = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect>
      <path d="M9 22v-4h6v4"></path>
      <path d="M8 6h.01"></path>
      <path d="M16 6h.01"></path>
      <path d="M12 6h.01"></path>
      <path d="M12 10h.01"></path>
      <path d="M12 14h.01"></path>
      <path d="M16 10h.01"></path>
      <path d="M16 14h.01"></path>
      <path d="M8 10h.01"></path>
      <path d="M8 14h.01"></path>
    </svg>
  `;

  const ARROW_RIGHT_SVG = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M5 12h14"></path>
      <path d="m12 5 7 7-7 7"></path>
    </svg>
  `;

  /**
   * Reusable company selection handler.
   * Captures company ID & name, saves to sessionStorage, and navigates to the dashboard.
   *
   * @param {{id: string, name: string}} company
   * @param {HTMLButtonElement} cardButton
   */
  function selectCompany(company, cardButton) {
    const errorEl = document.getElementById("selection-error");
    if (errorEl) errorEl.hidden = true;

    try {
      // Visual confirmation before transitioning
      document.querySelectorAll(".company-card.is-selected").forEach((el) => {
        el.classList.remove("is-selected");
      });
      if (cardButton) {
        cardButton.classList.add("is-selected");
      }

      window.AMS.saveSelectedCompany(company);

      const targetUrl = `company-dashboard.html?companyId=${encodeURIComponent(company.id)}`;
      window.setTimeout(() => {
        window.location.href = targetUrl;
      }, 110);
    } catch (error) {
      console.error("[AMS] Unable to select company:", error);
      if (errorEl) {
        errorEl.textContent = "Unable to open the selected company. Please check browser storage settings and try again.";
        errorEl.hidden = false;
      }
    }
  }

  /**
   * Creates a single accessible square company card element.
   *
   * @param {{id: string, name: string}} company
   * @param {string|null} previouslySelectedId
   * @returns {HTMLButtonElement}
   */
  function createCompanyCard(company, previouslySelectedId) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "company-card";
    button.id = `company-card-${company.id}`;
    button.dataset.companyId = company.id;
    button.dataset.companyName = company.name;
    button.setAttribute("role", "listitem");
    button.setAttribute("aria-label", `Select ${company.name} (${company.id})`);

    if (previouslySelectedId === company.id) {
      button.classList.add("is-selected");
    }

    const iconWrapper = document.createElement("span");
    iconWrapper.className = "card-icon";
    iconWrapper.innerHTML = BUILDING_ICON_SVG;

    const body = document.createElement("span");
    body.className = "card-body";

    const nameEl = document.createElement("span");
    nameEl.className = "card-name";
    nameEl.textContent = company.name;

    const actionEl = document.createElement("span");
    actionEl.className = "card-action";
    actionEl.innerHTML = `<span>Select Company</span>${ARROW_RIGHT_SVG}`;

    body.appendChild(nameEl);
    body.appendChild(actionEl);

    button.appendChild(iconWrapper);
    button.appendChild(body);

    button.addEventListener("click", () => selectCompany(company, button));
    return button;
  }

  /**
   * Renders all company cards into the grid container.
   *
   * @param {Array<{id: string, name: string}>} companies
   */
  function renderCompanyGrid(companies) {
    const grid = document.getElementById("company-grid");
    if (!grid) return;

    grid.innerHTML = "";
    const existingSelection = window.AMS.getSelectedCompany();
    const selectedId = existingSelection ? existingSelection.id : null;

    const fragment = document.createDocumentFragment();
    companies.forEach((company) => {
      fragment.appendChild(createCompanyCard(company, selectedId));
    });

    grid.appendChild(fragment);
  }

  /**
   * Initializes the homepage.
   */
  async function initHomepage() {
    const yearEl = document.getElementById("current-year");
    if (yearEl) {
      yearEl.textContent = String(new Date().getFullYear());
    }

    const errorEl = document.getElementById("selection-error");
    try {
      const companies = await window.AMS.loadCompanies();
      if (!companies || companies.length === 0) {
        throw new Error("No companies are configured.");
      }
      renderCompanyGrid(companies);
    } catch (error) {
      console.error("[AMS] Failed to load companies:", error);
      const grid = document.getElementById("company-grid");
      if (grid) grid.innerHTML = "";
      if (errorEl) {
        errorEl.textContent = "Could not load company list. Please refresh the page.";
        errorEl.hidden = false;
      }
    }
  }

  document.addEventListener("DOMContentLoaded", initHomepage);
})();
