# Dashboard status classification fix

The dashboard previously grouped Printer Not Connected under queue, then counted
queue/service alerts as Toner/Queue. It also counted alerts instead of unique kiosks.
Now every assigned kiosk contributes exactly once. Offline includes unreachable
kiosks and disconnected printers; service faults and unconfirmed readings have
separate Service and Unknown buckets. Stale hardware readings are not shown as
live while the kiosk is offline. Historical logs are not modified.

Deploy from the existing frontend checkout:
  git pull --ff-only origin main
  npm run build:production
Publish dist/ using the existing Nginx web-root procedure. If Nginx already serves
this dist directory, no extra copy is needed. Hard-refresh the dashboard.
No backend pull/restart, database change or kiosk service reset required.
The cache version is 1.2.20-dashboard-status-20261204.

Rollback: restore the previous served static assets or rebuild previous frontend
commit f6243ff. Do not discard local changes or replace nginx configuration.
29 frontend tests and production build pass. No live deployment performed.
