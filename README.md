# AMS – Attendance Management System (Phase 1)

Phase 1 delivers the corporate homepage, dynamic six-company selection grid, and company-specific placeholder dashboard using HTML5, CSS3, and Vanilla JavaScript.

## Project Structure

```text
AMS/
├── index.html               # Homepage: AMS header & 6 dynamic company cards
├── style.css                # Homepage responsive stylesheet (2×3 mobile, 3×2 desktop)
├── companies.js             # Separate company data layer & future Sheets API adapter
├── script.js                # Homepage rendering, selection & sessionStorage handler
├── company-dashboard.html   # Placeholder dashboard with sidebar & 6 module views
├── dashboard.css            # Responsive dashboard & mobile drawer stylesheet
├── dashboard.js             # sessionStorage reader, navigation & back button logic
├── assets/
│   └── icons/
│       ├── building.svg     # Reusable corporate building icon
│       └── favicon.svg      # AMS favicon
└── README.md                # Local run & Google Sheets integration guide
```

## Running Locally

You can open `index.html` directly in a browser, or run a lightweight local server (recommended so `fetch()` works properly when Google Sheets is connected):

### Option 1: Python
```bash
cd AMS
python3 -m http.server 8080
```
Then open `http://localhost:8080` in your browser.

### Option 2: VS Code Live Server
Open the `AMS/` folder in VS Code, right-click `index.html`, and choose **Open with Live Server**.

## Company IDs (Phase 1 Sample Data)

| Company ID | Company Name |
| --- | --- |
| `COMP001` | Company 1 |
| `COMP002` | Company 2 |
| `COMP003` | Company 3 |
| `COMP004` | Company 4 |
| `COMP005` | Company 5 |
| `COMP006` | Company 6 |

All company records live in `companies.js` (`DEFAULT_COMPANIES`) and are rendered dynamically onto the homepage. Clicking a card saves `{ id, name, location, dailyWageRate, selectedAt }` in `sessionStorage` under `ams_selected_company` and navigates to `company-dashboard.html?companyId=<ID>`.

## Future Google Sheets Integration (Phase 2+)

1. Create a Google Sheet with tabs: `Companies`, `Workers`, `WageRates`, `Attendance`, `Payments`, `Payroll`, and `Users`.
   - In the `Companies` tab, include columns: `id`, `name`, `location`, `dailyWageRate`, `status`.
2. Deploy a Google Apps Script Web App bound to the spreadsheet:
   - Handle `GET ?action=getCompanies` and return JSON:
     ```json
     {
       "companies": [
         { "id": "COMP001", "name": "Alpha Constructions", "location": "Mumbai", "dailyWageRate": 650, "status": "active" }
       ]
     }
     ```
   - Never embed Google API keys or private spreadsheet credentials in frontend JavaScript.
3. Update `AMS_CONFIG` inside `companies.js`:
   ```js
   const AMS_CONFIG = {
     appName: "AMS",
     appFullName: "Attendance Management System",
     dataSource: "sheets",
     appsScriptUrl: "https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec",
     storageKey: "ams_selected_company",
   };
   ```
   `loadCompanies()` automatically fetches from the Apps Script endpoint and falls back to `DEFAULT_COMPANIES` if the request fails.
