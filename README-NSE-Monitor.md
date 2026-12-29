> Stock Story integration: start_dashboard.bat now opens Stock Story at the same local URL. Select Manage indices & lists to open NSE Index Monitor. The two pages share the same data folder and update endpoint. See README.md for current installation and upgrade instructions.

# NSE Index Monitor — v2.1 (integrated into Stock Story v1.0)

A lightweight, self-contained constituent explorer for **108 NIFTY indices**: 34 sectoral, 51 thematic, and 23 broad-market indices. Includes an official NSE end-of-day performance monitor and personal custom sectors. Strategy indices, RSI, relative strength and leadership-consistency history are not included in this stage.

## View
Open `nse-monitor.html` directly in a browser. It embeds the latest downloaded snapshot, so no server or browser access to NSE is needed. Select a category card, search by index/company/symbol/ISIN, and click an index to view or download its constituents.

## My Stocks — personal watchlist
- Click the **My Stocks** tab beside Broad Market Indices.
- Enter one or multiple NSE symbols (separated by commas or spaces) and choose **+ Add stocks**. Suggestions are populated from the downloaded index constituents.
- Click **+ Track** beside a stock inside an expanded index to add it directly.
- Import a CSV containing a Symbol header, or a plain TXT file containing comma- or whitespace-separated symbols. Download the watchlist CSV for backups or to import on a different computer.
- Duplicate symbols are ignored; remove a symbol from the watchlist without changing index membership.
- Stock metadata and membership are resolved from the embedded NSE snapshot. A manually added symbol not found in the snapshot is retained and marked as manual, not treated as verified NSE data.
- The watchlist is stored in browser localStorage, separate from the official constituent dataset. The Python refresh does not overwrite it. Open the regenerated index.html at the same browser URL/path; local-file storage behavior can vary between browsers. Export a CSV backup before moving the file, changing browsers, or clearing browser storage. If storage is unavailable, a warning is displayed and the list can still be exported. Watchlists do not automatically sync between computers.

## My Sectors — personal groups (v2.1)
1. Select **My Sectors** beside My Stocks, enter a group name, and click **+ Create sector**. Alternatively click **Create Cyber Security example** when no custom sectors exist to create the eight example symbols discussed previously. This is an optional editable watchlist, not an official or exhaustive classification.
2. Select a sector name to edit its members. Paste NSE symbols separated by commas, semicolons or spaces, or import a CSV with a Symbol column / TXT file. Suggestions include the historical NSE price archive as well as current index constituents. Unknown or ambiguous symbols stay in the group with a visible warning; duplicate resolved securities are not counted twice.
3. Rename or delete the selected group, remove individual stocks, or export its members as CSV. The same stock can be in multiple groups.
4. The overview shows daily, weekly, monthly, 3M, 6M, yearly and YTD results and the number of valid member prices / total unique members. Select **Gainers & Losers** inside a group for the stock ranking and custom dates. Select **My Sectors** in the performance Universe selector to rank groups or member stocks, and **Official + My Sectors** to compare official indices and custom groups with a shared comparison window. All Indices still means the 108 official indices only.
5. Export all group definitions with **Export sector backup** (JSON); import the backup on another browser/computer. Imports merge by case-insensitive sector name and union member symbols, never silently remove your existing groups. Export before clearing browser storage or moving to a different URL/browser. Groups are stored in localStorage under a separate key, not committed to GitHub or sent to NSE. No additional server/database is needed.
6. Sector return = arithmetic mean of each unique member's raw stock-price percentage return over the same two trading dates. A synthetic base value of 100 and end value of 100 + sector return are shown when comparing groups to official index closes. Only members with valid closes at both endpoints are included; valid / total coverage is shown. A sector without valid prices is unranked. Current membership is applied retrospectively, not a point-in-time or rebalanced index. Corporate actions may distort raw returns.
7. The existing incremental **Update Prices** job refreshes available NSE closing prices used by both official and custom groups; it never alters custom membership. Securities not present in the archive cannot be priced.

### Upgrade an existing v2.0 installation
If you have already collected newer prices or constituent-change history, stop the old local dashboard first and back up the entire project (particularly the **data** folder). Extract v2.1 into a new folder, copy your existing data/constituents.json and data/price_history.json into the new project's data folder **only if they are your newer snapshots**, then run `python update_constituents.py --render-only` and `python validate_snapshot.py` in the new project folder before launching it. Otherwise use the bundled snapshots. Continue using the same localhost URL/browser to retain your existing My Stocks. Always keep watchlist CSV and sector JSON backups; a different file:// path or hosted URL has separate browser storage.

## Manual update button — Windows (recommended)
1. Extract the full project to a normal folder.
2. Double-click `start_dashboard.bat`. Python 3.10+ is required. Keep the terminal open.
3. The browser opens at `http://127.0.0.1:8765/`. Click **Update from NSE** to refresh constituents or **Update Prices** to refresh the market closing-price history.
4. Watch progress across the 108 indices or the price archive dates. After a successful or partial refresh with new data, the dashboard reloads into **Constituent Changes** or **Gainers & Losers**, respectively.
5. The updater keeps existing verified constituent lists if a download fails. Only one refresh per project can write data at a time.

Alternatively run `python dashboard_server.py` from the project folder. The local server listens on loopback only; no API token or public network access to the server is required. The downloader still requires access to official NSE websites. Press Ctrl+C to stop the local server.

If you open `index.html` directly, the manual button explains how to launch the server. A standalone HTML file cannot execute Python or bypass NSE browser download restrictions. On a standard GitHub Pages project URL the button links to the repository's **Refresh NSE constituents and prices** workflow; sign in and use **Run workflow**. For a custom domain, open the repository's Actions tab manually. The scheduled workflow remains enabled only when you configure it in your repository.

**Watchlist migration:** the file:// page and http://127.0.0.1:8765/ are different browser storage origins. Export My Stocks from your old page, then import the CSV into the new local dashboard once. Thereafter, the same local URL retains the watchlist across NSE updates.

## Step 2 — Gainers & Losers
Open the **Gainers & Losers** tab (or use the shortcut within a category, My Stocks, or expanded index). Select All Indices, Sectoral Indices, Thematic Indices, Broad Market Indices, My Stocks, My Sectors, or Official + My Sectors. Rank official index closing levels, equal-weighted custom-sector returns, or unique constituent/member stocks; My Stocks ranks stocks only. Select one index or custom sector for its stock leaders.

Periods:
- Daily: previous published trading session to latest session.
- Weekly: five published trading-session intervals.
- Monthly, 3M, 6M, Yearly: calendar lookbacks from the latest closing session.
- YTD: closing value on the last published session of the previous calendar year.
- Custom: last verified session on or before both selected dates, using only archived coverage. Future or unresolved comparison dates are rejected.

All assets use the same base and end session. Missing base or end prices are excluded, not zero-filled. Returns use the raw official NSE closes: (end/base - 1) × 100. Select Top 5, 10, 20, 50 or all positive and negative results separately. The CSV exports all filtered priced assets, including unchanged. Stock ranks use the current index membership snapshot (not historical point-in-time membership). Stock prices are unadjusted; splits, bonus issues, dividends and other corporate actions may materially distort the raw price return. No intraday or live quote calculation is included.

### Price-data update
Run:
```powershell
python update_prices.py
```
or use **Update Prices** in the local dashboard. By default the downloader checks 400 calendar days and caches successfully downloaded sessions. The first historical backfill can take several minutes; subsequent runs only fetch missing/new dates. The preceding successful checkpoint is kept if interrupted. To request older custom periods:
```powershell
python update_prices.py --start 2024-01-01 --end 2026-12-28
```
Use `--retry-missing` to retry older dates when an archive report was not published at the time of the earlier attempt. The official index report supplies the published-session calendar; a 404 indicates no published file for that date, not necessarily proof the exchange was closed. HTTP/parse failures are flagged and do not silently resolve a date boundary across the gap. Previously successful data are retained. Custom dates require loaded coverage; newer indices and recently listed stocks may lack older closes.

Sources: NSE official archived `ind_close_all_DDMMYYYY.csv` index data and UDiFF `BhavCopy_NSE_CM_0_0_0_YYYYMMDD_F_0000.csv.zip` equity files. Price history includes eligible cash-market equity, SME, REIT/InvIT and other monitored series, resolved by ISIN when available and otherwise by unique symbol. The daily GitHub workflow refreshes both constituent and price data. No Upstox access token needed.

## Constituent change history
The new tab compares each newly verified source with its previous comparable successful constituent list, recording Added and Removed events, detection timestamp, index, symbol, company, ISIN and source. The included data establishes the first baseline. History begins empty, grows with future updates, and is saved atomically in `data/constituents.json` and embedded into `index.html`. Keep the data folder when replacing project files. Filters support status, category, keyword, and observed date range (IST); export filtered history to CSV.

Changes are detections, not official effective membership dates. Six indices remain month-end snapshot sources; those records show their source as-of date. Download failures retain the previous good list; source-type transitions and older monthly snapshots are excluded from change logging. Symbol renames with unique matching ISIN and unchanged symbols are not treated as changes. No historical additions or removals prior to the baseline have been invented.

## Refresh locally (Windows / macOS / Linux)
Python 3.10+ is required. No external packages or Upstox access token are needed.

```powershell
cd NSE-Index-Monitor
python update_constituents.py
python validate_snapshot.py
```

If any requests fail, run:
```powershell
python update_constituents.py --retry-unavailable
```

The updater saves `data/constituents.json` and regenerates both self-contained dashboard pages (`index.html` and `nse-monitor.html`). Existing successfully validated data is retained if the next request fails; the affected index becomes stale. A first-time failure remains unavailable. The command returns exit code 2 if any indices are stale or unavailable. A successful month-end source is labeled separately and does not cause a refresh failure.

## Deploy to GitHub Pages
1. Extract the ZIP and upload the **contents** of `NSE-Index-Monitor` into a new repository, including the hidden `.github` folder.
2. Only if you are authorized to publish the data: in Settings → Pages, choose **GitHub Actions** as the source, and create a repository Actions variable named `ENABLE_PAGES` with value `true` (Settings → Secrets and variables → Actions → Variables). The workflow then deploys the web page directly, without relying on a branch build. If the variable is absent, the workflow only refreshes and commits data.
3. In Actions, enable the workflow and run **Refresh NSE constituents and prices** manually. The workflow also runs weekdays at 4:45 PM IST (subject to GitHub scheduling delays).
4. For a private personal dashboard, keep the repository private and use an appropriate private hosting option.

## Source and timestamps
- The frozen catalog stores 108 official NSE Indices detail-page URLs. `--refresh-catalog` verifies the official category counts before replacing the catalog; it refuses unexpected changes.
- The updater follows official "Index Constituent" CSV links on those pages; on subsequent runs it reuses the verified source URLs, and rediscovers them if downloads fail. If an index has no public CSV, the script can use the published NSE sector-distribution chart on the detail page, parsing its official JSONP data without executing code. Those lists are explicitly labeled **month-end** and retain the chart's membership date. The company name, series and ISIN are enriched by unique symbol from official CSV lists; unmatched fields stay blank.
- NSE source modified is the HTTP Last-Modified timestamp, when the official server supplies it. It is **not** the effective membership-change date. The chart month-end date is displayed separately.
- Last verified is the successful CSV download time. Last attempt records the most recent request attempt. All displayed times use IST.
- Memberships include securities in more than one index. Unique securities are deduplicated by ISIN where available, otherwise symbol. Some indices may include REITs/InvITs or other securities.
- Verify your right to redistribute NSE data before making the dashboard public. NSE also offers licensed data subscriptions for detailed data.
- A large fall in constituent count (over 60%) is flagged for review rather than automatically replacing the existing list.

## Files
- `index.html`: generated browser-ready dashboard.
- `nse-monitor.template.html`: dashboard template; do not edit the generated data directly.
- `catalog.json`: fixed 108 index list with official URLs.
- `data/constituents.json`: actual source snapshot with metadata.
- `update_constituents.py`: official CSV synchronizer.
- `validate_snapshot.py`: snapshot consistency checks including history.
- `update_prices.py`: NSE end-of-day price and index historical downloader.
- `data/price_history.json`: cached daily close data and source coverage.
- `constituent_history.py`: membership comparison and persistent history.
- `dashboard_server.py`: local refresh server, with progress monitoring.
- `start_dashboard.bat`: Windows launcher.
- `.github/workflows/update-nse.yml`: scheduled refresh and commit automation.

Next stage: relative strength, RSI and leadership-consistency rankings.
