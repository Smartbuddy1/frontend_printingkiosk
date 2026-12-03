# Forms list labels - rc36

The customer forms list now shows the form title, thumbnail, page count and
Preview button. The PDF/DOC badge and description line (including the generic
"PDF template document." text) are removed from this page. Stored document
types/descriptions, actual files, preview and print handling are unchanged.
No backend data migration or service/assignment change is required.

Built on rc35; all its internet and payment reconnect fixes are retained.
Remote handoff is specifically rc35 to rc36, per the user's corrected installed
version. Existing application-v2 signing trust and exact installed file hashes
must match. KIOSK-01 remains excluded. No live publish/restart/payment occurs.

Files: E:/PrintingKiosk-Releases/rc36/PrintingKiosk-rc35-to-rc36.pkrelease
and PrintingKiosk-rc36-Full-Setup.zip. Upload the remote file in Super Admin,
select the intended compatible rc35 kiosk and publish while it is idle.
Check the reported installed version becomes 1.2.20-rc.36. Real device output
has not been tested here. Use the retained rc35 full setup only for separately
authorized idle maintenance/recovery, preserving kiosk identity and settings.
