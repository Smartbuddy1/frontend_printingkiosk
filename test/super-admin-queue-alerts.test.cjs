const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../super-admin.js"), "utf8");
const kioskId = "KIOSK-04";
function log(category, title, status = "active") {
  return { kioskId, category, title: kioskId + " - " + title, status, createdAt: "2026-12-13T08:25:00Z" };
}

function openAdmin(kiosk, alertLogs = []) {
  const context = vm.createContext({
    window: { location: new URL("http://localhost/super-admin"), addEventListener() {} },
    document: { querySelector: () => null },
    localStorage: { getItem: () => null },
    URLSearchParams,
    snapshot: { data: { kiosks: [{ kioskId, ...kiosk }], alertLogs } }
  });
  vm.runInContext(source, context);
  vm.runInContext("state.snapshot = snapshot", context);
  return context;
}

test("queue-only status and saved history disappear from the center, dashboard logs and bell", () => {
  const logs = [log("Queue", "Printer Not Connected"), log("queue", "Print Job Stuck", "resolved")];
  for (const kiosk of [{ printerReady: false }, { printerHealth: { queueError: true } }]) {
    const admin = openAdmin({ status: "online", ...kiosk }, logs);
    const screen = admin.renderAlerts();
    assert.match(screen, /No active alerts/);
    assert.doesNotMatch(screen, /Printer Not Connected|Print Job Stuck|Print queue blocked|Queue Status/i);
    assert.doesNotMatch(admin.renderTopbar(), /<span>1<\/span>/);
    assert.match(admin.renderRecentMaintenanceLogsList(), /No recent maintenance alerts/);
    assert.equal(admin.filteredAlertLogs().length, 0);
    assert.equal(logs.length, 2);
  }
});

test("concurrent hardware and offline alerts survive queue suppression, including in PDF rows", async () => {
  const logs = [log("Service", "Printer Offline"), log("service", "Print queue blocked"), log("Paper", "Paper empty", "resolved")];
  const admin = openAdmin({ printerReady: false, printerHealth: { queueError: true, paperJam: true } }, logs);
  assert.match(admin.renderTopbar(), /<span>1<\/span>/);
  const screen = admin.renderAlerts();
  assert.match(screen, /Paper jam detected/);
  assert.match(screen, /Printer Offline/);
  assert.match(screen, /Paper empty/);
  assert.doesNotMatch(screen, /Print queue blocked/i);
  assert.doesNotMatch(admin.renderRecentMaintenanceLogsList(), /Print queue blocked/i);
  const offline = openAdmin({ status: "offline", printerHealth: { queueError: true } });
  assert.equal(offline.superAdminOperationalAlerts()[0].category, "network");

  let rows;
  admin.window.jspdf = { jsPDF: class {
    internal = { pageSize: { getWidth: () => 210 } };
    setFont() {} setFontSize() {} setTextColor() {} text() {}
    setDrawColor() {} setLineWidth() {} line() {} save() {}
    autoTable(options) { rows = options.body; }
  } };
  admin.loadImageAsDataUrl = admin.loadImageNaturalSize = async () => null;
  admin.redrawWatermarkOnAllPages = admin.drawPdfCompanyFooter = () => {};
  await admin.window.downloadAlertsReportPDF();
  assert.deepEqual(Array.from(rows, row => row[3]).sort(), ["Paper empty", "Paper jam detected", "Printer Offline"].map(title => kioskId + " - " + title));
});

test("Super Admin dashboard shows revenue charts and recent logs without the kiosk status chart", () => {
  const admin = openAdmin({ status: "online", printerHealth: { queueError: true } });
  const dashboard = admin.renderDashboard();
  assert.doesNotMatch(dashboard, /Kiosk Alert & Status Distribution|Toner\/Service|Toner\/Queue/);
  assert.match(dashboard, /7-Day Daily Revenue/);
  assert.match(dashboard, /Top Revenue Projects/);
  assert.match(dashboard, /Recent Logs/);
});
