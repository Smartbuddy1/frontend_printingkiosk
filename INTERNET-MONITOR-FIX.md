# Internet monitor and rc30 remote update - rc35

Fixes reproduced code defects: stalled DNS/connect checks blocked successful
probes, Node networking differed from the kiosk browser's Windows proxy path,
and a stale navigator.onLine value overrode fresh external reachability.
Checks now use Electron net.request, with a wall-clock deadline, no cached
responses and first-success completion. Remaining probes are aborted. The
configured API (including a custom port) is checked alongside two independent
external endpoints. Loopback/private backend addresses are not internet proof.
Redirects and unexpected generic-probe responses are rejected.

Native reachability takes precedence over browser adapter heuristics. Browser
offline events still block immediately until the next native check. Polling is
normally every five seconds, with a four-second request limit. Browser-only
mode retains its existing offline behavior; printer readiness gates remain.

Includes rc34: retain the same payment/QR during a disconnect, verify it on
reconnect, print once only after confirmation, and retain the original remaining
payment countdown. Timeout clears documents; late replies cannot restart it.
See PAYMENT-RECONNECT.md for payment scope and late-payment staff recovery.

Handoff: complete setup ZIP plus a signed rc30-to-rc35 application-v2 delta in
E:/PrintingKiosk-Releases/rc35. The delta is checked against the exact verified
rc30 installer inventory and existing signing trust; it does not rotate keys or
alter kiosk identity, assignments, backend records or settings. KIOSK-01 remains
excluded. Select only compatible rc30 kiosks in Super Admin; publish while idle.
No live update is published by the build. Frontend GitHub publication does not
install the desktop monitor; use the signed remote release for existing kiosks.

Validation uses simulated DNS stalls, network/TLS errors, captive responses,
reconnect and printer/payment flows. Actual KIOSK-04 network and physical output
have not been exercised here, so device acceptance is still required. Public
API availability is not proof of payment/webhook delivery. A verified old setup
is retained for idle-only recovery; do not overwrite an active paid job.

Electron networking reference: https://www.electronjs.org/docs/latest/api/net
