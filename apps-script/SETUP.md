# Stock Story — Apps Script scheduler

The five Actions workflows are independently dispatchable. The shared coordinator serializes all writes and automatically runs downstream stages:
- **NSE Daily Update:** NSE constituents, prices/volume → hourly data → RSI paper trading and monthly momentum → analysis → website.
- **Hourly Candle Update:** Upstox candles → RSI strategy report → Top 20 analysis → website.
- **Strategy Update:** cached hourly RSI report and monthly momentum → website.
- **Stock Analysis Update:** Top 20 OHLC/indicators → website.
- **Website Publishing:** validate existing data and publish without downloads.

Scheduled Apps Script checks run every five minutes, use Asia/Kolkata and select the most recent due candle. The hourly targets are 10:20, 11:20, 12:20, 13:20, 14:20, 15:20, 15:35; NSE end-of-day slots are 16:45, 17:15, 18:00, 19:00, 20:00 and 21:00, Mon–Fri. It does not dispatch when a pipeline is active. Two attempts are allowed for hourly and the first daily slot; one per later evening slot. A current verified NSE close and current completed-period breakout coverage (`eod_ready`) suppress additional daily downloads, including after a manual refresh. Holidays can show stale/partial because the scheduler is weekday-based, not a market holiday calendar. Delayed triggers are possible; hourly fetching catches up from provider history. The pipeline publishes source freshness and partial status in data/update_status.json and at https://surajpjoshi.github.io/stockstory-test/update_status.json after deployment.

## Setup (owner must perform authorization)
1. On GitHub: Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token. Select only repository `surajpjoshi/stockstory-test`. Repository permissions **Actions: Read and write**, **Contents: Read-only**. Choose a reasonable expiration. Keep token private (no source code or chat).
2. Open https://script.google.com/home/projects/create and name project Stock Story Scheduler. Paste all contents of `Code.gs` into the editor and save.
3. In Project Settings → Script properties, create `GITHUB_TOKEN` with the token value. Set project timezone Asia/Kolkata. Do not share the project with untrusted editors.
4. Select and run `testConnection`; approve Google authorization prompts. Check execution log. This only tests read access. Then run `runWebsitePublishing` to test an actual GitHub dispatch without downloading market data. Wait for GitHub Actions workflow to complete.
5. Select and run `installScheduler` once. It replaces only its own trigger. Verify a scheduled hourly or daily workflow and data freshness in Actions. No laptop is needed.
6. **Only once verified:** in the repository Settings → Secrets and variables → Actions → Variables, add repository variable `APPS_SCRIPT_PRIMARY` with value `true`. Until then the original GitHub schedule remains unchanged through Stock Story Scheduled Fallback. Once true, GitHub schedules become backup checks at 10:35–14:35 hourly, 15:32, 15:45 and 17:05 IST. The coordinator deduplicates already-ready slots. App Script skips active workflows.
7. To disable Apps Script, run `removeScheduler` and remove/set `APPS_SCRIPT_PRIMARY` to false. Existing scheduling resumes.

Backup times (IST): 10:35, 11:35, 12:35, 13:35, 14:35, 15:32, 15:45, 17:05 (initial daily retry). Additional evening slots 17:15, 18:00, 19:00, 20:00 and 21:00 always have GitHub fallback triggers regardless of the primary setting. The final completed unsuccessful retry produces one Telegram operational notice if the channel is configured and enabled.

**Upgrade an existing project:** replace its `Code.gs` with the v2.8 repository file and save, then run `testConnection()` and `installScheduler()` once. The GitHub token in Script properties stays unchanged; the installer replaces only its own existing trigger. GitHub fallback already covers every later evening retry even before this owner-side upgrade.

The data provider remains Upstox; maintain the existing `UPSTOX_ACCESS_TOKEN` GitHub secret. Google Apps Script's token is separate and does not access brokerage data. The scheduler is best effort; it reduces dependence on GitHub cron but cannot guarantee exact start times, API availability, runner availability or publication duration. No real trades are submitted. If GitHub returns a terminal failure, check the logs; expired tokens must be rotated manually.


## Troubleshooting: Address unavailable
Update to the latest Code.gs (v2.8), save, and run `testNetwork` first. The public connectivity checks do not send your GitHub token or trigger any workflow. If GitHub API root or repository returns an HTTP status, the connection is reaching GitHub; then run `testConnection` to verify authenticated access. A network/transport exception with no status is different from HTTP 401, 403 or 404. The script retries read-only requests and safely falls back to the plain workflow-list URL. It does not blindly resubmit dispatch POSTs on an ambiguous transport failure. If GitHub stays unreachable but Google succeeds, the issue may be Google-to-GitHub connectivity or an organizational URL/IP restriction; check the service/admin configuration before changing the token. Keep the original GitHub schedule active until the Apps Script trigger is successfully verified.
