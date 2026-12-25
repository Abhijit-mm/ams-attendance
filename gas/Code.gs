/**
 * AMS – Attendance Management System
 * Google Apps Script Backend API (Code.gs)
 *
 * Setup:
 * 1. Open "AMS Database" in Google Sheets:
 *    https://docs.google.com/spreadsheets/d/1a3oQ6nHE4XqvkrITFk3roWbcCec7xIQNkvrWH4Vb3U8/edit
 * 2. Click Extensions -> Apps Script.
 * 3. Paste this entire file into Code.gs and Save.
 * 4. Click Deploy -> New deployment -> Select type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy the Web App URL and paste it in AMS -> Settings -> Google Apps Script URL
 *    (or set AMS_CONFIG.appsScriptUrl inside companies.js).
 */

const SPREADSHEET_ID = "1a3oQ6nHE4XqvkrITFk3roWbcCec7xIQNkvrWH4Vb3U8";
const DRIVE_FOLDER_ID = "1L7WypADbj9i5lOMyXVz6_MJEJotNQO0B";

const SHEETS = {
  COMPANIES: "Companies",
  WORKERS: "Workers",
  WAGE_RATES: "WageRates",
  ATTENDANCE: "Attendance",
  PAYMENTS: "Payments",
  PAYROLL: "Payroll",
  USERS: "Users",
};

function getSpreadsheet() {
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function getSheetData(sheetName) {
  const sheet = getSpreadsheet().getSheetByName(sheetName);
  if (!sheet) return [];
  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) return [];
  const headers = values[0];
  return values.slice(1).map((row) => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[String(h).trim()] = row[i] === undefined ? "" : row[i];
    });
    return obj;
  });
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function nextId(sheetName, prefix) {
  const rows = getSheetData(sheetName);
  const num = rows.length + 1;
  return prefix + String(num).padStart(3, "0");
}

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || "getCompanies";
    const companyId = (e && e.parameter && e.parameter.companyId) || "";
    const date = (e && e.parameter && e.parameter.date) || "";

    if (action === "getCompanies") {
      const companies = getSheetData(SHEETS.COMPANIES).filter((c) => c.id);
      return jsonResponse({ ok: true, companies });
    }

    if (action === "getWorkers") {
      let workers = getSheetData(SHEETS.WORKERS).filter((w) => w.workerId);
      if (companyId) workers = workers.filter((w) => w.companyId === companyId);
      return jsonResponse({ ok: true, workers });
    }

    if (action === "getAttendance") {
      let records = getSheetData(SHEETS.ATTENDANCE).filter((r) => r.attendanceId);
      if (companyId) records = records.filter((r) => r.companyId === companyId);
      if (date) records = records.filter((r) => String(r.date).slice(0, 10) === date);
      return jsonResponse({ ok: true, records });
    }

    if (action === "getSummary") {
      const workers = getSheetData(SHEETS.WORKERS).filter(
        (w) => w.workerId && (!companyId || w.companyId === companyId)
      );
      const records = getSheetData(SHEETS.ATTENDANCE).filter(
        (r) =>
          r.attendanceId &&
          (!companyId || r.companyId === companyId) &&
          (!date || String(r.date).slice(0, 10) === date)
      );
      const present = records.filter((r) => r.status === "Present").length;
      const halfDay = records.filter((r) => r.status === "Half-Day").length;
      const absent = records.filter((r) => r.status === "Absent").length;
      return jsonResponse({
        ok: true,
        summary: {
          totalWorkers: workers.length,
          presentToday: present,
          halfDayToday: halfDay,
          absentToday: absent,
        },
      });
    }

    return jsonResponse({ ok: false, error: "Unknown action: " + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const action = body.action || "";

    if (action === "addWorker") {
      const w = body.worker || {};
      const sheet = getSpreadsheet().getSheetByName(SHEETS.WORKERS);
      const workerId = w.workerId || nextId(SHEETS.WORKERS, "WRK");
      const row = [
        workerId,
        w.fullName || "",
        w.mobileNumber || "",
        w.companyId || "",
        w.joiningDate || "",
        w.status || "Active",
        w.photoUrl || "",
      ];
      sheet.appendRow(row);
      return jsonResponse({ ok: true, worker: { workerId, ...w, status: w.status || "Active" } });
    }

    if (action === "markAttendance") {
      const r = body.record || {};
      const sheet = getSpreadsheet().getSheetByName(SHEETS.ATTENDANCE);
      const attendanceId = r.attendanceId || nextId(SHEETS.ATTENDANCE, "ATT");
      const selfieInUrl = r.selfieInData ? saveSelfieToDrive(r.selfieInData, attendanceId + "_IN") : (r.selfieInUrl || "");
      const selfieOutUrl = r.selfieOutData ? saveSelfieToDrive(r.selfieOutData, attendanceId + "_OUT") : (r.selfieOutUrl || "");

      const row = [
        attendanceId,
        r.date || "",
        r.companyId || "",
        r.workerId || "",
        r.timeIn || "",
        r.timeOut || "",
        selfieInUrl,
        selfieOutUrl,
        r.gpsIn || "",
        r.gpsOut || "",
        r.status || "Present",
      ];
      sheet.appendRow(row);
      return jsonResponse({ ok: true, record: { attendanceId, ...r, selfieInUrl, selfieOutUrl } });
    }

    return jsonResponse({ ok: false, error: "Unknown POST action: " + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function saveSelfieToDrive(dataUrl, fileName) {
  try {
    const parts = String(dataUrl).split(",");
    if (parts.length < 2) return "";
    const contentType = (parts[0].match(/:(.*?);/) || [])[1] || "image/jpeg";
    const bytes = Utilities.base64Decode(parts[1]);
    const blob = Utilities.newBlob(bytes, contentType, fileName + ".jpg");
    const folder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
    const file = folder.createFile(blob);
    return file.getUrl();
  } catch (err) {
    return "";
  }
}
