# Payment QR and offline presentation - 3 December 2026

Portrait provider QR cards retain their native proportions and quiet zones with
larger responsive limits. Offline home shows the normal Offline banner rather
than the separate connection-interrupted/payment-recovery panel. On reconnection,
verification and expired-document support messages remain. Payment reservations,
verification, no-double-print handling and expiry logic are unchanged.

This is a display fix. The separately investigated native internet detector bug
is NOT fixed here: its proposed edit was rejected by automatic approval review.
No webhook configuration change, live transaction, restart or kiosk update was run.

rc33 preserves rc31 and changes only app.js, styles.css and version. The unfinished
DigiLocker admin changes in dev35 are not included. E:/PrintingKiosk-Releases/rc33
holds the full setup because C: is low on space. Install/update only when idle.

Validation: 69 source regressions passed serially, 6 frontend export tests and
production build passed. Packaged portrait QR checks passed at 1920x1080,
1366x768, 800x600 and 390x844, including image/card bounds. Offline browser tests
confirmed the long recovery panel is hidden while offline and delayed verified
payment still prints exactly once in fixtures. Hardware/live payment not tested.
