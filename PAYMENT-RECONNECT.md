# Payment reconnect — rc34

Built from rc33. The payment page retains its existing job, QR, private print
buffers and remaining payment countdown on internet loss. It does not issue a
new QR on reconnect. Status polling verifies the same backend job, with a
10-second request deadline and one request at a time. Confirmed payment starts
the existing print flow once. Failed payment during recovery does not create
another order. Offline is shown without raw connection error text.

The payment page normally allows three minutes. Disconnect/reconnect does not
restart that deadline. On expiry the session returns Home and clears documents;
late responses cannot restore the session or print a later customer's documents.
A payment confirmed after expiry requires staff to check the existing job and
arrange printing/refund; no new charge is created by this release.

Other screen timeouts, printer behavior, payment verification on the server,
backend records, activation and updater trust are unchanged. KIOSK-01 stays
excluded. This release does not fix the separate native false-offline detector.

Validation: mock-only reconnect, duplicate response, expiry, late response,
single-flight polling, failure and QR-creation interruption tests. Packaged
browser flows use mock payments and printer output. Real payment, webhook
delivery, target-PC installation and physical printing need device acceptance.

Deployment: full setup ZIP on E:/PrintingKiosk-Releases/rc34. Source publication
is separate from EC2 deployment and Mini PC installation; no live restart or
payment is performed. Roll back to retained rc33 only when the kiosk is idle,
using the normal authorized installer workflow and preserving kiosk identity.
