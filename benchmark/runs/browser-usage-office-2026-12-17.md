# Office browser usage · 2026-12-17

All times are Asia/Dhaka. These are local session-log counts, not billed-token measurements. The audit does not launch Chrome or call a model.

| Window | Browser observations |
| --- | --- |
| 00:00 to 12:13:39, before the compact DOM-probe commit | 7 successful clicks. 4 explicitly requested a snapshot, and all 4 of those results were clipped. The first same-tab follow-up was another click (3), a text wait (2), a snapshot (1), or unobserved (1). |
| 12:13:39 to 13:26 | 5 browser calls: 1 tab list, 2 clipped snapshots, and 2 failed clicks. No compact calls or successful clicks were logged. |
| 13:12:07 to 13:28, after the compact wait commit | No browser calls were logged. |

The sample is too small to assess real-session adoption, changes in retries, or savings. Recheck after normal browser usage and confirm Pi has reloaded the browser extension before comparing versions.

```sh
python3 scripts/pi-usage-audit/audit.py --start "$START" --end "$END" --summary-json
python3 scripts/pi-usage-audit/test_browser_audit.py
```
