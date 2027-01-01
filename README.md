# Stock Story v3.3

Stock Story is the main analysis dashboard. NSE Index Monitor v2.1 remains the accompanying data and universe management module. Both use the **same** authoritative NSE index constituent and historical price snapshots. The live test project is deployed independently from production.

## v3.3 — Step 6: Market Breadth & Regime

Open **Market Breadth** (#breadth). Select any of the broad-market indices, or all unique monitored stocks, and choose Nifty 50/500 as the regime and rotation benchmark. The date follows the latest verified NSE close unless pinned to a historical session; all filters are saved independently of the other tabs.

- EOD advance/decline/flat counts and A/D ratio use only comparable consecutive stock closes. A zero decline denominator is shown as “No declines” when applicable, not a division by zero. The cumulative A/D line is rebased within the selected window and resets after inadequately covered sessions.
- Above 20/50/200 simple DMA and Wilder daily RSI(14) distributions use eligible-stock denominators separately, with coverage against the full selected cohort visible throughout. A missing stock/session, missing official action filing coverage, or unresolved capital action breaks the historical indicator sequence. Verified same-ISIN share factors maintain price continuity. No forward filling or inferred adjustment.
- A descriptive **bullish** regime requires the benchmark strictly above both 50/200 DMA and both stock breadth percentages at or above the configurable bullish threshold (default 60%). **Bearish** uses both benchmark averages strictly below and breadth at or below the complementary 40% threshold. Other valid days are mixed/transitional; if requisite 50/200 DMA coverage is below the configurable 80% minimum or benchmark evidence is absent, classification is withheld. This is not a backtested trading regime filter and does not change any strategy.
- Historical charts and table show regime, A/D, participation, RSI and benchmark averages; select 10 or 30 sessions, 3/6 months or 1 year. Charts break below the coverage threshold. Search/filter stock detail (with Chartink links) and export breadth history and stock detail to CSV.
- Sector rotation uses official index closes: current relative strength in percentage points (index return minus selected benchmark return) compared with the preceding equal rolling period. Quadrants: Leading (positive/nonnegative RS and rising/nonnegative change), Improving (negative RS and rising/nonnegative change), Weakening (nonnegative RS and falling), Lagging (negative RS and falling). Missing comparable periods remain unavailable. Filter sectoral/thematic/broad/all, quadrant, sort, hover over a plotted point, drill down to Performance, export CSV.
- Optional signal-regime study uses the persistent Step 5 archive, signals belonging to the selected **current** cohort and date window; the regime is classified on the preceding verified trading session, before each signal, rather than using its signal-day closing data. Evaluate a 1/5/10/20/60-session horizon, censor observations maturing after the selected historical as-of, keep missing and pending outcomes out of completed denominators, and export the result. The signal archive is loaded only on request.

All historical breadth uses today's known constituent snapshot, not point-in-time membership, which introduces survivorship/composition bias. Price comparisons exclude dividends. There are no extra API requests, new scheduler, changed Telegram/email settings, or real orders. The existing daily publication automatically refreshes the market price and indicator inputs.

## v3.2 — Step 5: Signal Performance Analytics

Open **Signal Analytics** (#signals). This is an event-study dashboard, not a new trading strategy or a portfolio return. The existing alert-report job now preserves an append-only `signalAnalytics` object in the public `data/alert_feed.json` alongside its unchanged seven-day notification list. The record key is the existing stable alert ID: the first published signal price/context wins, repeat refreshes do not duplicate it, and the prior available feed seeds the archive on rollout. Earlier expired signals are not reconstructed. It is not a delivery receipt; muted entry alerts may be included. No new API token or scheduler is required.

Included: monthly RSI watchlist crosses; forward Monthly Momentum paper buys (separate universe/variant); RSI Hourly Pullback BUY SIGNAL; swing breakouts (regular/high volume) and multi-timeframe confirmations. Retests, failed breakouts, exits, and duplicate RSI/breakout paper buys are excluded. Multi-timeframe/portfolio events may overlap, so event counts are not independent trades. The archive retains the originally recorded universe, breakout rank/volume, reference price and first-known feed timestamp.

Evaluate 1, 5, 10, 20 and 60 **subsequent trading sessions**, excluding the signal day, from the original signal reference price to the official NSE daily close. MFE/MAE and configurable favorable/adverse thresholds (default +10%/−5%) are based only on verified daily closes, starting from zero, not intraday extrema or executable fills. Target and adverse hit rates can overlap; first-hit statistics determine which is observed first at a close. Official share factors are applied only where verified; incomplete filing coverage, missing session/stock marks and unresolved corporate action gaps invalidate affected horizons. A pending observation is not a losing trade and does not enter any completed-outcome denominator. Benchmark excess uses stock signal-day close versus horizon close and the corresponding official Nifty 50/500 closes, not an intraday reference baseline. No fees, dividends or actual orders are included.

Filters: strategy, recorded universe, kind, timeframe, signal date range, symbol/company, horizon, benchmark, thresholds, journal status and sorting. Saved locally, independent of the Strategy/Portfolio Lab settings. Compare horizon performance, strategy/timeframe breakdown and monthly signal cohorts; examine the paginated journal (all five horizon returns, selected status and MFE/MAE, latest verified move up to 60 sessions, Chartink links, target/adverse dates and excess). CSV exports include the filtered journal and monthly cohort summaries. The existing data refresh and publication workflow updates the archive and closes automatically, without any change to NSE/Upstox schedules, notification settings or real trading.

## v3.1 — Step 4: Portfolio Lab & advanced paper-trading analysis

- Open the Portfolio Lab tab. Choose Nifty 200 or Nifty 500, historical backtests or a separate 2027+ paper replay, and Nifty 50 or Nifty 500 benchmark.
- Compare the published basic and 200 DMA monthly-momentum portfolios, monthly-RSI/hourly-pullback and one selected swing-breakout timeframe. The original monthly-momentum capital is fixed; capital, position slots and estimated per-side costs in the lab apply only to the new independent RSI/breakout replays. Strategy rule settings are inherited from the saved Strategy tab, without overwriting them.
- Daily NSE mark-to-market equity, drawdown (withheld for incomplete marks), net win rate, profit factor, monthly equity change, realized/unrealized P&L, open holdings and a searchable trade journal are available with CSV exports. Click stock symbols for Chartink. Lab filters and applied settings persist locally.
- Historical momentum begins in 2025; RSI/breakout history starts in 2026. Forward RSI/breakout replays start from fresh capital in 2027 and are recalculated from available reports; they are not immutable trade ledgers. Breakout candle shards load on demand for the selected timeframe. No missing valuation is forward-filled and blocked/pending source reports are labeled. No actual trades, dividend reinvestment, taxes or separate slippage simulation. 
- New tests: `node test_portfolio_lab.js` plus the existing UI integration tests. Swing breakout open positions now propagate the corporate-action boundary for valuation withholding.

## v3.0 — Step 3: Corporate Actions & Data Accuracy

The initial deployment can run in publish-only mode; the first Stock Analysis refresh bootstraps filing evidence and verifies recent OHLC. Later scheduled daily updates maintain the filings archive.

- **Data Health → Corporate Actions & Price Accuracy**: filters and CSV for source evidence, ex-dates, share factors, raw moves, declared dividends, pending filings, and unresolved large price gaps. The audit runs on the embedded raw NSE archive even before official filings have been downloaded.
- The daily price update attempts the official NSE corporate-filings website export (best-effort public web endpoint, not a guaranteed API). It retains previous evidence on failure, tracks checked date ranges, and never treats an empty/failed response as verified. Stock Analysis bootstraps the first attempt on an existing archive. For an official NSE downloaded CSV, run `python corporate_actions.py --csv path/to/CorporateActions.csv`, then `python update_constituents.py --render-only`. A CSV import does not claim full date coverage.
- Same-ISIN bonus factors and explicit old/new split face values are applied only where both neighboring verified NSE closes are compatible with the declared ratio. Ambiguous ratios, conflicting filings, multi-ISIN transitions, mergers/rights and unexplained single-session gaps (40% fall / 65% rise) require review; no factor is inferred from price alone. Comparisons across a review boundary are unavailable; cash dividends are recorded but not reinvested. Raw NSE closes and quantities are never overwritten.
- Stock Story and Data Management performance, relative strength, historical leadership, Wilder RSI, and comparable volume use the shared audit. Actual displayed endpoint prices remain raw. Upstox daily Stock Analysis compares each dated OHLC bar with official NSE raw or verified-adjusted close, rejects misaligned observations, and repairs the latest five sessions using the official NSE UDiFF archive shared with Swing Breakout. Missing historical OHLC is still not fabricated.
- Swing Breakout and RSI pullback use raw execution candles with corporate-action boundaries and suppress stale cross-boundary setups/exit fills. Paper holdings crossing a capital event withhold marks rather than falsely record a stop or profit. Monthly Momentum uses adjusted cross-date ranking returns and pauses rebalancing of holdings requiring reconciliation. Existing frozen momentum signals and source trade reports are preserved; this is not a corporate-action entitlement/cash-in-lieu ledger, and historical reports may change when replayed with verified evidence. A full historical report refresh is needed before comparing old/new performance. No schedule, token, alert preference or stored raw quote changes.
- Tests: `node test_corporate_actions.js` and `python -m unittest test_corporate_actions` cover verified split/duplicate/conflict, ambiguous identity, unexplained gaps, raw immutability, failure retention, point-in-time returns, provider raw/already-adjusted OHLC, official repair, and paper-boundary guards.

## v2.9.1 — Step 2: Data Health Dashboard

- New independent **Data Health** tab in both navigation bars. Reads the embedded constituent, price, momentum, pullback and analysis reports and the published breakout manifest, workflow receipt, alert feed and delivery summaries. No candle shards are fetched just for diagnostics. The receipt is read from the Pages root (or the local data route); if neither route responds, the embedded build-time receipt remains visible with an explicit fallback notice.
- Compare official index coverage, unique member price/quantity coverage, current eligible RSI-pullback candles, historical range completion, Stock Analysis aligned daily and hourly RSI, swing breakout hourly/daily/completed week/completed month, momentum archive and alerts. Source status is evidence-based; unknown/missing or stale evidence is not silently called current. Search gaps and export CSV diagnostics.
- Shows nominal IST weekday schedule (10:20 through 15:35 hourly; 16:45 through 21:00 daily/retries), most recent observed slots, last job outcomes and last successful stage. New refresh receipts preserve those stage records beyond the 48-slot window. A separate explicit public GitHub API check shows latest run statuses when available; API access can be rate limited.
- Direct links to existing manual workflows, local updater, GitHub Actions and private Apps Script executions. No Apps Script changes or tokens required: private trigger installation/execution status and active primary/fallback choice cannot be independently verified by static Pages. Market holidays, special sessions and late publication can shift nominal targets. Delivery status is a published acknowledgement, not a guarantee of receipt. All existing refresh schedules and workflow responsibilities remain unchanged.

## v2.9 — Step 1: Separate historical and forward simulations

- Strategy 3: saved **Portfolio / report period** filter separates the 2026 historical test (including the fixed four-way exit comparison) from an independent 2027+ editable paper replay. No 2026 holdings, cash, pending fills or pre-start hourly setups enter the fresh 2027 simulation. Earlier hourly candles remain RSI warm-up. The current watchlist automatically switches its modeled holdings at the new-year boundary, independently of the selected report period.
- Historical entries, exits, trigger frontiers and marks are capped at the 2026 end; January fills and prices cannot alter the 2026 test. It remains an adjustable reconstruction and is subject to subsequently recovered historical data, rather than a locked trade ledger.
- The Strategy 3 server alerts and Strategy 4 server paper simulation start fresh in 2027; Strategy 4 breakout detection and retest/failed-breakout tracking continue without resetting price history. For Strategy 4's interactive research portfolio, use the existing date range controls (saved dates intentionally preserved). Strategy 2's independent forward portfolio is unchanged. No API token, schedule, notification preferences or data snapshots are changed by this release.
- The 2027+ replay is not a persistent append-only live portfolio; those execution checkpoints, locked strategy settings and the shared Portfolio Lab are a subsequent step. Until actual 2027 candles arrive, the fresh simulation has no trades.

## v2.8 — Verified daily OHLCV and delayed NSE retry

- Apps Script targets 16:45, 17:15, 18:00, 19:00, 20:00 and 21:00 IST, Monday–Friday. All hourly slots are unchanged. GitHub fallback runs the evening retry slots even if Apps Script is primary. A successful current-date close plus current daily/closed-week/closed-month strategy candles sets `eod_ready`, distinct from historical backfill and the other strategies' source status. Subsequent scheduled attempts skip market downloads; a manual update also satisfies the day. The final unsuccessful completed attempt reserves one deduplicated Telegram operational notice (market holidays or provider delay are possible). Triggers and publishing are best effort, not exact deadlines.
- Strategy 4 imports official NSE CM UDiFF OHLCV by ISIN, validated trade date, OHLC structure, volume and archived NSE close. One shared archive fetch per required recent date, only cached for the current and historical leader union; at most the five latest verified sessions per run. Official observations cannot be overwritten by a stale Upstox reply. Upstox remains the hourly and historical daily source, and a fallback for absent official records. The correction checks the actual aligned observation at the target trading date, not HTTP success. Raw OHLCV remains in the ignored private cache; only derived results and freshness are published.
- Weekly/monthly breakouts continue to require completed periods and all verified daily bars. A missing report on the current period's last day does not confirm the period; holiday-ended periods may wait for the subsequent verified session. The watchlist has separate NSE, hourly, daily, weekly and monthly freshness cards; stale daily/closed-period cells are visibly pending instead of showing a misleading no-breakout result. Existing strategy filters, saved settings, paper portfolios and notification selections are preserved.
- Existing Apps Script projects require the owner to paste the updated `apps-script/Code.gs`, save and run `testConnection` and `installScheduler`; existing GitHub credentials and five-minute trigger remain valid. The GitHub fallback is already configured to attempt the evening retries without that change. No tokens are included in source.

## v2.7 — Telegram chart cards and before/after follow-ups

Telegram uses chart image + short caption + Chartink/Stock Story buttons when the cached completed candles or verified daily/hourly close history support a chart. Chart cards use the alert time as the cutoff; partial/future candles and unverified daily data are excluded. When only closes exist, a line chart is explicitly labeled; if data or rendering is unavailable, the existing text message is sent. No extra market API calls are made; raw OHLC data remains in private Actions caches. Up to 10 individual chart photos per run by default; other events are text-batched with duplicate protection. Failed breakout remains muted. Test mode sends a clearly labeled synthetic sample photo (if charts are enabled), not a live signal.

After verified closing data becomes available, a successfully delivered entry-type alert with known signal price is followed up once after 7 subsequent trading sessions. The return uses the original signal price and the verified close exactly at that horizon, not actual realized paper P&L. Its same-day cohort is the unique stocks with that strategy, event type and timeframe for which alerts were successfully delivered, measured only where price history is complete. Missing outcomes are not counted as losses. No historical backfill messages are sent for pre-v2.7 alerts. Raw prices may be distorted by corporate actions. The server profile controls `telegram_chart_cards` (true), `telegram_photo_limit` (10), and `telegram_followup_sessions` (7, 0 disables follow-ups). A GitHub commit is required to apply edits; email/browser behavior is unchanged.

## v2.6 — Alert-type filtering

The Alerts tab has separate checkboxes for all nine event types, saved on each browser. The selected types also apply to pop-up browser notifications. The default hides standalone FAILED BREAKOUT alerts; all other event types remain enabled. The server notification profile mirrors this default for Telegram messages and daily email summaries, via the new notification_types array in alert_config.json. Normal and high-volume breakouts are independently selectable. The raw alerts feed, swing breakout history, signals, performance statistics, and paper exit rules are unchanged; PAPER SELL alerts are distinct even if a failed breakout caused the exit.

Use **Use selection for Telegram & email** to populate the server configuration draft, then copy/download the JSON and commit it to alert_config.json in GitHub. A static website cannot update repository settings directly without an authorized service. The dashboard distinguishes local filters from published server settings. All historical events remain viewable by selecting their types.

## v2.5 — Installable Stock Story app

Stock Story is a Progressive Web App (PWA) with a manifest, app icons, standalone mode, a manual Refresh app button, and the existing notification service worker. Open the live HTTPS site in Chrome/Edge on Android or Windows, choose **Install app**, and launch it from the home screen or desktop. On iPhone/iPad, use Safari Share → Add to Home Screen and enable Open as Web App if offered. No app-store download is needed.

The PWA uses network-first navigation and an explicit offline message rather than serving stale cached market prices. All data, alerts, browser permissions and existing saved settings remain as before on the same browser and origin. Device/browser storage may be separate (notably for iOS home-screen web apps). Telegram and email are server-side; app notifications are checked while open only. Installation itself does not implement background Web Push. The Install app button displays browser-specific directions when a native install prompt is not available. Localhost is also supported.

## v2.4 — Alerts & Notifications

The **Alerts** tab displays a rolling seven-day public signal feed for all four strategies, email/Telegram delivery status, and opt-in browser notifications. No actual brokerage orders are made. The existing Google Apps Script and GitHub Actions refresh schedule is unchanged. Notification processing runs after market reports are built and the reservation ledger is committed, before Pages deployment. Repeated runs use stable per-event IDs. Explicitly rejected sends may be retried (up to three attempts); uncertain sends are not repeated automatically.

### Setup

1. Telegram: create a bot with @BotFather, send your bot /start, and obtain the private chat ID via the Bot API getUpdates method on your own machine. Create repository Actions secrets TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.
2. Email: create ALERT_EMAIL_USER, ALERT_EMAIL_APP_PASSWORD (an email provider app password, not your normal login password), and ALERT_EMAIL_TO. Gmail SMTP with STARTTLS on port 587 is the default; optional ALERT_EMAIL_HOST overrides the host.
3. In GitHub Actions > Refresh NSE constituents and prices > Run workflow, select **alert-test**. This sends only an explicit test message to the configured channels, no trading signals. The dashboard shows delivery status, not destinations.
4. In the Alerts tab click Enable browser notifications and approve permission; Test browser notification checks your device. The site polls every minute while open. No guaranteed push when the site is closed or suspended.

Never store credentials in alert_config.json, Javascript, URLs shared with others or any public repository file. Secrets belong in GitHub Settings > Secrets and variables > Actions. Changing a profile is not a credential operation.

### Server profile and coverage

Edit alert_config.json in the repository to change enabled strategies, Telegram/email, the Nifty 200/500 scope, Momentum portfolio scopes, breakout ranking windows (3M/6M/YTD), frames, pivot, buffer, volume threshold, and paper allocation/exit parameters. The initial alert profile uses Nifty 500 for RSI/pullback/breakout and both Momentum universes. Breakout paper trades are independent for each timeframe using the primary 3M ranking period; other selected periods produce deduplicated breakout/retest/failed-breakout signals. A common-session multi-timeframe confirmation is emitted once per stock/session. Strategy 3 uses the portfolio evaluator with combined exit by default; percentage-only and trailing modes are available via the profile. Saved browser filters remain independent. Custom range collection stays in the Strategy tab and does not trigger server alerts in v2.4.

Telegram delivers current-session events; hourly events older than 180 minutes are skipped by default. Daily email is emitted once after 16:45 IST only when current-session stock and index closes are verified. Strategy 2 sends forward paper trades only (starts January 2027), not backtests or previews. Monthly RSI crossover is provisional until monthly close; weekly/monthly breakouts use completed candles. Late, missing or incomplete archives can suppress notifications. Delivery may be delayed by data refresh, GitHub runner availability and provider/network restrictions. The public feed contains market research events only and never credentials, email addresses or chat IDs.

## v2.3 — Strategy 4: Swing High Breakout (multi-timeframe)
- Strategy → Swing High Breakout: independently choose Nifty 500, Nifty 200 or My Stocks; positive Top 20 gainers for 3M, 6M, YTD or custom dates. The latest ranking uses verified daily NSE closing returns. Hourly historic eligibility uses the previous verified NSE session; daily, weekly and monthly use the signal session close. Historical windows recalculate the ranks on each date (not using today's winners). For custom history, rank from the selected custom start through each signal date, up to custom end. Historical official universe membership is today's constituent list; results carry survivorship bias.
- Select hourly, daily, weekly, monthly or All; symmetric confirmed pivot width 1–10 candles each side (default 3), lower-high or any swing, strict close crossing the last confirmed pivot plus 0/0.5/1% buffer. No repeated signal per swing/buffer. Breakout volume is the actual BO candle quantity; its ratio uses only the preceding 20 completed contiguous candles of that timeframe, never includes BO candle. Optional minimum ratio (0 means off). Failed BO = subsequent close below raw pivot; retest = later candle low within/below 0.5% above raw pivot and close at/above it, before failure. Weekly/monthly aggregate completed daily OHLCV, exclude incomplete periods. Source times are shown.
- Watchlist, historical signal ledger, status/filter/search/pagination, multi-timeframe confirmations and CSV. Date and strategy settings persist in localStorage. Four independent paper portfolios share adjustable capital (default ₹1 lakh per timeframe), maximum slots, stop (5%), target (10%), optional failed-breakout exit and estimated cost (0.15% per side). Whole shares, allocate cash to vacancies, no duplicate open stock within a timeframe. Stops/targets trigger at completed closes and fill at a verified next opening. Monthly report and full trade CSV. Simulations only; no orders. Historical start 1 Jan 2026; warm-up earlier. No invented missing OHLCV or volumes.
- Data: existing NSE close archive alone cannot establish actual highs/lows. Read-only Upstox OHLCV is aligned to NSE daily prices wherever available; the private cache retains 4-year daily history for weekly/monthly warm-up. Hourly collector requests only current and former Top 20 leaders, including warm-up and exit observation windows. It reuses full OHLCV received by the existing Stock Analysis workflow and incrementally backfills prior eligible leaders in bounded batches. Derived breakout events and compressed stop/target frontiers (not raw OHLCV archive or tokens) are published as a small data/breakout_report.json manifest and bounded per-timeframe data/breakout_shards files, loaded on demand. To keep the report compact the published signals are restricted to historical eligibility under at least one configured Top 20 selection; raw candle observations still cover warm-up and exit windows. Missing gaps, incomplete historical collection, stale marks and corporate actions can materially affect simulated outcomes. Report coverage describes progress, not a guarantee of complete candles.
- Existing daily/hourly/analysis/strategy workflows invoke the new stage. Manual workflow mode **breakout** collects only Strategy 4; `python breakout_refresh.py --max-requests 320` locally with authorized token, then render-only. Historical ranges resume from private Actions cache. Browser-local lists cannot be read by GitHub Actions: download **collection settings JSON** from Strategy 4, replace repository breakout_config.json and run breakout mode to add custom rank ranges / My Stocks to the server-side collection. Until then browser ranking still works, but uncollected stocks are marked unavailable. No token in config. Raw cache stays in .breakout-cache and is ignored by Git. Review data provider redistribution terms before public deployment.

## v2.2 — Trailing profit and 2026 exit comparison
- Strategy → Monthly RSI >70 · Hourly RSI Pullback → Exit mode → Trailing profit. Initial stop (default 5%), activation by profit (default 5%) or hourly RSI (default 70), and trailing distance (default 3%) are adjustable. No fixed profit target in trailing mode. Optional independent monthly and hourly RSI exits are off by default. Apply settings to save and replay; previously saved exit modes are preserved.
- The high-water mark is the highest verified completed hourly close since entry (or entry price if higher); the active stop is the greater of the initial stop and the high-water mark × (1 − trail distance). It never decreases. A breach at a completed close triggers a next verified opening fill, not a fill at the stop price.
- Four independent 2026 cash-constrained paper portfolios compare A: fixed 10% target; B: 5% activation/3% trail; C: 10% activation/5% trail; D: hourly RSI 70 activation/5% trail. All use the selected starting capital, max slots, fees, initial stop and universe; no monthly/hourly RSI exit in comparison portfolios. Select any variant with its Use button. Ending equity, net return, daily maximum drawdown, closed trades, net win rate, average net closed-trade P&L and open holdings are downloadable.
- Drawdown uses verified NSE daily closing marks and actual modeled cash; if marks are missing, drawdown is unavailable. The comparison is frozen at 31 December 2026 and excludes later executions. Candidate threshold-event data v3 is regenerated from the existing private hourly cache (push marker [trailing-report]), without a new candle collection. If the cache is unavailable, the old report is retained and trailing results remain unavailable until the next successful hourly report.
- All results are simulations, subject to incomplete coverage, corporate actions, survivorship bias, price gaps and estimated fees; no real orders. A trailing stop is not guaranteed to preserve profit.

## v1.9 — Adjustable capital portfolio and percentage-only exits
- Strategy 3 defaults to ₹1,00,000 starting capital and five maximum concurrent positions, both adjustable and saved. At each verified entry, available cash is divided by vacant slots; fees are reserved and only affordable whole shares are purchased, no borrowing. Existing holdings are retained; simultaneous entries use stable ISIN order. Exit proceeds replenish cash. Signals skipped for capital/slots do not create phantom holdings.
- Combined exit mode preserves prior stop/target/hourly/monthly RSI behavior. Percentage-only mode disables both RSI exits entirely, but retains the monthly crossover and hourly pullback entry conditions. A percentage stop or target must be enabled. Percentages trigger on confirmed hourly closes, not intrabar touches; next-open execution can exceed stop levels. The historical collector extends previously qualifying stocks' windows through the available end of 2026 for percentage exits.
- Separate capital-based portfolio summary, realized monthly report, quantities, net P&L, cash, latest marked value, return, and CSV; one-share independent signal research remains available separately. Portfolio summary represents the full run; the report-month filter affects displayed ledger/monthly rows only. No historical equity/drawdown inferred from incomplete marks. Open unrealized includes paid entry cost, excludes hypothetical exit charges.
- Raw price corporate actions, stale marks and gaps may materially affect simulated results. Settings are browser-local; not real trades or broker account balances.

## v1.8.1 — Strategy 3 paper-trading analysis
- New summary beneath the Strategy 3 settings: signals, entries, closed/open trades, win/loss counts, gross and estimated net P&L, gross profit factor, average gross/net return, holding period, exit-reason breakdown, and best/worst trades. Changing the universe, report month or exit settings immediately recalculates the analysis. Watchlist search/status only filter the watchlist.
- Estimated costs default to 0.15% per side (editable and browser-saved; not broker-specific). Closed trades are attributed to their exit month; open marks are the latest available and filtered by entry month, not historical month-end marks. CSV contains analysis and assumptions. One-share trading model, not a fixed capital portfolio.

## v1.8 — Flexible Strategy 3 exits
- Strategy → Monthly RSI >70 · Hourly RSI Pullback: enter stop-loss (default 5%), profit target (initial editable default 10%) and hourly RSI exit (default 70). A value of 0 disables that individual trigger. Click **Apply exit settings** to immediately replay the available 2026 history, including re-entries and the watchlist. Applied settings persist in this browser across refreshes. Other strategies are unchanged.
- First threshold met on a completed hourly close wins (stop, target, then hourly RSI for simultaneous triggers). Monthly RSI ≤70 still exits at the next verified opening. Exit execution is the next contiguous verified candle open; a gap can delay execution, so a 5% stop is not a guaranteed maximum loss. No intrabar high/low touch simulation. Re-entry requires a fresh below-30 dip after exiting.
- The upstream cache remains private; the report includes derived potential entry opportunities and running return/RSI threshold-crossing events only, not the full hourly candle archive. This enables local recalculation without a new Upstox API call. CSVs include the applied settings and the trade ledger shows exit reason. All scenarios are one-share gross hypothetical trades, not capital-allocated portfolios or real orders.

## v1.7 — Strategy 3: Monthly RSI >70 / Hourly RSI pullback

Select **Strategy → Monthly RSI >70 · Hourly RSI Pullback**. Expand **Read strategy conditions** to see the four-stage rule. The stock must have an observed monthly RSI crossover from ≤70 to >70, using the same provisional current-month close calculation as Strategy 1. That close becomes known to the hourly strategy only on the next session. A strict hourly RSI <30 arms the setup; a subsequent completed hourly candle with rising RSI produces a simulated BUY signal, even below 30. Entry is at the next contiguous candle open, and exit is on Monthly RSI ≤70 at the next verified open. No broker orders; paper reporting uses one share per signal, gross P&L, not a capital-allocated portfolio. Unfinished candles are excluded. Gaps reset RSI/setup and prevent an assumed next-open fill.

**Hourly data setup:** Stock Story's NSE EOD archive does not contain 60-minute candles. Use an authorized Upstox API access token (GitHub Settings → Secrets and variables → Actions → New repository secret named `UPSTOX_ACCESS_TOKEN`). Never commit the token or paste it into the webpage. The workflow checks hourly candles around 10:20–15:20 IST, 15:35 IST, and the normal EOD refresh. Scheduled GitHub Actions can be delayed. Without credentials, Stage 1 is available and hourly values/BUY signals remain unavailable. Expired/invalid tokens are reported rather than generating signals. The collector requests NSE equities by ISIN and publishes derived reports only; raw candles are kept in a local/Actions cache. Check market-data redistribution terms before enabling on a public website.

Manual historical backfill: select the workflow's `pullback_history` checkbox and run it. Strategy 3 backtests only 2026; December 2025 candles are warm-up only. The collector requests targeted date windows for instruments that had a verified above-70 crossover/run in 2026, plus exit windows. Completed requests are checkpointed; if incomplete, later hourly refreshes resume the remaining 2026 ranges without repeatedly downloading finished ranges. The dashboard reports planned/requested coverage and labels incomplete results provisional. The report covers only retrieved history and current members; data gaps and unadjusted corporate actions can affect results. The default initial fetch is recent 60 days for current qualifiers, not a full 2025–26 backtest. Older data can also be loaded locally: `python pullback_refresh.py --csv hourly.csv` with headers `isin,timestamp,open,close`, timestamp as candle start with timezone (e.g. `2026-12-29T09:15:00+05:30`). Then run `python update_constituents.py --render-only`. Local CSV/import data and API cache are not published by the workflow as raw inputs. Custom-only stocks without exchange candle data appear as unavailable.

## v1.6 — Monthly Momentum paper trading and backtesting
- Strategy → Monthly Momentum: separate Nifty 200 and Nifty 500 portfolios, each basic and with Nifty 50 200-day SMA market filter. ₹10 lakh initial virtual capital each; strict 20-session average actual traded value > ₹20 crore, six-calendar-month price return, five positions; retain existing eligible top-10 holdings, exit outside top 10, allocate cash equally to vacant slots without trimming retained holdings. Signal uses prior calendar month's last verified NSE session; fills use the next month's first session's official opening price. Whole shares and estimated 0.15% transaction costs on each side; no modeled slippage, cash interest, dividends or actual broker trades.
- Historical report covers Jan 2025 through Dec 2026 as data are available. The independent forward paper portfolios begin on first verified January 2027 trading session, with ₹10 lakh each. Dated membership and verified signals are persisted in `data/momentum_paper.json`; no old paper signal is rewritten. Latest partial-month rankings are previews, never orders.
- Every report includes monthly portfolio/benchmark returns, cash, gains, costs, drawdown, holdings, simulated trades and top-20 rankings. Equity comparison and CSV exports; mode/universe/variant/year/month settings persist.
- `momentum_refresh.py` independently caches verified NSE opening/closing/traded-value data and Nifty 50 closes back to warm-up dates in `data/momentum_market.json.gz`. Existing close/volume DB remains unchanged. The existing GitHub daily/manual workflow runs it and embeds the generated report; local manual refresh: `python momentum_refresh.py --workers 5`. First backfill may take time; incomplete inputs are retried on later runs. Unavailable required signal or execution prices block the simulation rather than inventing trades. Missing individual stock history excludes the security; no price fill-forward. Earlier validated reports remain viewable.
- Historical universe uses current saved constituent lists rather than point-in-time membership. Raw, unadjusted prices can distort returns around splits/bonuses/dividends; the report is indicative only. Month-end crossing and next-open validation tested with synthetic fixtures; actual NSE data coverage is reported independently.
- Tests: `python -m unittest test_momentum`, `node test_stockstory_ui.js`, `python validate_snapshot.py`.

## v1.5 — Strategy scanners
- Separate Strategy tab (also accessible from Data Management). First strategy: Monthly RSI (14) above 70. All unique monitored stocks, Nifty 500, individual groups, official constituent categories, My Stocks and My Sectors are supported.
- Current monthly RSI uses the evolving monthly candle at each NSE closing session and matches Technical Overview. A crossover requires previous session RSI ≤ 70 and current RSI > 70; the reported date is the latest verifiable crossing in the current uninterrupted above-70 run. The partial candle may reverse before month-end. If the first valid value was already above 70, or missing observations interrupt the run, the date is unknown until a later crossing is verified.
- Latest date follows newly archived closes; historical dates, universe, strategy, crossover window, search and sort persist in browser storage. New-crossovers-only and recent session filters, coverage summaries, Chartink links and CSV export are included. No additional feed or refresh schedule is required. At least 15 valid monthly closes are needed; raw closing prices can be affected by corporate actions.
- Run `node test_strategy_engine.js` to verify crossover dates, repeat crossing, missing data, and parity with Technical Overview. `node test_stockstory_ui.js` exercises scanner navigation, saved settings, results and export.

## v1.4.4 — flexible Market Dashboard
- Select Weekly (1W), 1M, 3M, 6M, YTD or Yearly (1Y). Nifty 50/500 benchmarks, strongest group, breadth, leading groups and their member-stock rankings all use the selected period and closing date.
- Period-ending date navigation moves backward to the previous comparison window and forward by the selected horizon; Previous/Next remembers exact visited dates. YTD uses calendar-year boundaries. Latest always returns to the newest verified close. Unavailable historical windows are disabled or show the existing archive warning.
- Performance drill-down retains the selected dashboard period, group and closing session; Technical drill-down retains that group and closing session. The independent 1M/3M/6M RS horizon and Daily/Weekly/Monthly RSI are unchanged.
- The chosen dashboard period and prior date navigation are remembered alongside all v1.4.3 filters. Stock symbols and company names are vertically aligned on separate lines, with clickable Chartink links and wrapping company names on mobile.

## v1.4.2 — Chartink stock links
- Click a stock symbol or company name in dashboards, rankings, technical scans, leadership history, or data management to open its Chartink chart in a new browser tab. The comparison chart's colored line markers still toggle series; stock names open Chartink. Click a comparison-chart point to pin its tooltip and follow the stock links.
- Links use the NSE symbol (URL-encoded). Indices and personal group names are not treated as stock symbols. Chartink's coverage and any sign-in requirements are external to Stock Story.

## v1.4 — Volume Spike Scanner
- Technical Overview includes a scanner that ranks volume multiples (session traded quantity / average of exactly the preceding 20 NSE trading sessions, excluding the current session).
- Minimum threshold defaults to 3×; select from 1× to 10× in 0.5× steps. Filter by selected group, Nifty 500, all unique monitored stocks, category, My Stocks or My Sectors; search, sort and export results.
- Official NSE CM UDiFF Bhavcopy `TtlTradgVol` supplies quantities (shares/units). The price updater fetches missing volumes for the most recent 60 calendar days, then appends EOD volume with new data. Historical volume comparisons are unavailable until all 21 quantities are present. Existing closing-price archive is retained.
- A zero current volume is valid, but a zero baseline average or any missing session makes the ratio unavailable. Price change is shown for context, not a buy signal.

## v1.3 — Historical Rankings & Leadership
- New `index.html#history` view, with navigation from all five tabs.
- Stocks: select any monitored index/group (default Nifty 500), deduplicated union of official/custom constituent universes, or personal watchlist. Indices & sectors mode ranks official closing index levels and equal-weighted custom group returns.
- Historical lookback: last 10 or 30 trading sessions, or trailing 3 months, 6 months or 1 calendar year. Default 3 months. Independent selectable return period: Daily, Weekly (five trading-session intervals), 1M (default), 3M, 6M, 1Y or YTD. Daily ranks for each date use only prices through that date.
- Top 5/10/15/20/50 leadership cutoff; default Top 10. Consistency = Top N appearances / valid ranked sessions × 100. The adjustable consistency threshold defaults to 50%. Sort by consistency, streaks, latest rank, average rank or symbol. The table reports coverage, best/average/latest rank, longest/current consecutive Top N streak and last appearance. Sessions with no rankable assets are excluded from the denominator. Missing asset observations do not count as appearances or extend streaks.
- Rank heatmap includes both Top N and other ranks; latest dates first, with tooltips, pagination, filters, stock search and a date-specific Top N table. CSV export includes metrics and all daily ranks for filtered assets.
- Historical analysis uses the saved current constituent universe, not point-in-time constituent membership. Return data are unadjusted. History preferences are saved in the browser; latest-close selections roll forward automatically.
- No changes to the NSE download schedules or databases.

## v1.2 — split dashboard workspace
- **Dashboard** (default): Nifty 50 and Nifty 500 selected-period returns, strongest group, breadth, top sector/index rankings and top stocks within each leader. Defaults to the 34 sectoral indices, top five groups and top five stocks each. Choose other universes, top three/five/ten groups, five/ten stocks and 1M/3M/6M RS horizon.
- **Performance**: existing benchmark cards, sector strength, comparison chart and stock ranking with all eight period options.
- **Technical Overview**: complete sortable/searchable/exportable nine-column RS and three-column RSI table, with separate as-of date. Direct links from the dashboard preserve the group and selected closing session. Historical RSI plans end at the selected closing date (no future weekly or monthly close is included).
- **Data Management**: existing NSE Monitor and its constituent lists, My Stocks, My Sectors, stock import/export and update controls, accessible through the same application navigation. Existing monitor features remain available.
- Weekly ranking uses the preceding five trading-session intervals, not a strict Monday-Friday calendar week. Weekly previous/next controls move by five sessions. Historical groups use the saved current constituent snapshot, not point-in-time membership.
- Bookmark the individual views at `index.html#dashboard`, `index.html#performance`, `index.html#technical` and `nse-monitor.html`. Only the selected view is visible.

## v1.1 — stock relative strength and RSI
- The new Stock Relative Strength & RSI section lists **every member of the selected group** independently of the chart period and top-N filter. It uses the latest archived NSE closing session.
- 1M/3M/6M excess price return against Nifty 50, Nifty 500 and the selected index (or equal-weighted custom/watchlist group), in percentage points. Each horizon uses common calendar comparison boundaries.
- Daily, weekly and monthly Wilder RSI(14), using the last market session of each calendar week/month. Current partial weekly/monthly candles are included. Missing observations and unresolved archive gaps break the RSI sequence; 15 consecutive valid closes are required. All indicator columns can be sorted and filtered by stock symbol/company, with CSV export.
- The price downloader now uses an 800-day rolling fetch window to provide around 26 months of history, reusing successful cached sessions. Initial backfill may take time and depends on archive availability. Monthly RSI is blank until 15 monthly closes are available, including for recent IPOs. No adjustment for splits, bonus issues or dividends is applied.
- GitHub push deployment regenerates both pages from the repository's current database, without fetching or overwriting archived prices. Scheduled/manual runs refresh the longer window.

## v1.0.1 — hover ranking
When hovering the comparison chart, all currently visible series (including visible benchmarks) are ranked by the return at that particular trading session, from the highest positive return down through negative returns. Missing observations come last. The tooltip displays the highest 13 visible series and indicates how many more are available; hidden legend series are excluded. Highlighted points follow the same order. No historical data, ranking calculations, or downloader logic was changed.

### Upgrade without overwriting existing data
Stop the old local server. To update an existing Stock Story v1.0 folder, copy only the new `stockstory_ui.js` and `index.template.html` into that folder. Run `python update_constituents.py --render-only` and restart with `start_dashboard.bat`. Your existing data files and personal lists remain unchanged. Alternatively, extract the full ZIP to a new directory and transfer your newer data files before regenerating if needed.

## Quick start — Windows
1. Extract the full ZIP to a normal folder. Python 3.10+ is required for the update server; no pip packages or Upstox API token.
2. Stop any previous NSE Index Monitor local server (Ctrl+C in its terminal), then double-click `start_dashboard.bat`.
3. Open http://127.0.0.1:8765/ (the launcher normally opens it automatically).
4. Use the Dashboard, Performance, Technical Overview or Historical Rankings & Leadership tabs.
5. Open **Data Management** to edit lists and refresh NSE constituents. All four views share the same navigation.

You may open `index.html` directly offline; its database is embedded. Manual NSE updates require the local server or the repository workflow. The separate Stock Story HTML preview is only a snapshot, not an auto-updating instance. The two browser pages have separate local-file storage behavior in some browsers; use the local server for reliable sharing of browser-saved lists.

## Dashboard functionality

- Index category filter: all 108 official indices (34 sectoral, 51 thematic, 23 broad market), each official category, My Sectors, My Stocks, or official + custom sectors.
- Select one index or group to rank its current member stocks.
- Daily (one trading interval), Weekly (five trading intervals), Monthly, 3M, 6M, Yearly, YTD, and Custom dates. Previous/next navigation walks through earlier valid windows; custom edits use the selected dates and older navigation returns to your previous window.
- Top 5/10/15/20/50 or All stocks; top/bottom performers (sort all priced members) or strict positive gainers / negative losers.
- Benchmarks: actual official Nifty 50, selected official index and Nifty 500 closing-price returns. For custom groups/My Stocks, the selected benchmark is a synthetic equal-weighted member return.
- Sector Strength: strongest or weakest groups in the selected category. Select a ranked row to drill down to its members. Bars show positive/negative values around zero, scaled to the visible results.
- Interactive chart of daily price returns from a common base of 0%, dashed benchmark lines, toggle series using legend, hover or use arrow keys to inspect sessions, and expand the chart to full screen. Missing observations break the lines; no interpolation is used. When more than 50 stocks are ranked, the chart initially shows 50 for readability; **Plot all selected stocks** can show the rest.
- Ranking Summary: base/end closes, raw price return, excess return against Nifty 50 and the selected sector in **percentage points**, symbol/company search, CSV export of displayed filtered rankings. All panels use identical base/end sessions.
- Latest available published index session and price snapshot generation timestamp in IST shown in the header; stock archive gaps and missing member closes are visible.
- Panels can be independently collapsed.

## Database and calculation conventions

The original bundled baseline contained 271 archived sessions (24 Nov 2025 – 28 Dec 2026), 108 indices and 3,822 securities. The live snapshot has since been extended through the 800-day historical fetch window; the actual dates and coverage vary with the latest verified NSE downloads.

`data/constituents.json` and `data/price_history.json` are the two shared data files. The updater renders both standalone HTML pages with embedded snapshots. There is only one downloading workflow and one authoritative database. Embedded HTML copies are presentation snapshots, not independently maintained databases.

- For a return, use the same actual trading sessions for each asset: (end close / base close - 1) × 100. Calendar boundaries resolve to the preceding published trading session only if archive coverage around the boundary is confirmed. Dates before loaded history and unresolved dates are flagged.
- Weekly uses five published-session intervals, standard month/year periods use calendar lookbacks, YTD uses the previous year's final archived session. Custom start and end must resolve to different trading sessions.
- The chart uses original daily closing prices, not interpolated or adjusted prices. Dividends, splits, bonus issues and other corporate actions can distort raw price returns. This is not a total return series.
- Stock ranks use today's saved constituent snapshot; they are not a historical point-in-time constituent ranking.
- Missing/ambiguous stock identifiers and absent endpoint prices are excluded (not set to zero); denominators and coverage are shown.
- Custom sector returns are the arithmetic mean of unique member price returns with valid prices at both endpoints. Every custom-chart point uses the same endpoint-valid cohort: a missing intermediate close for any of that cohort creates a chart gap. A group with no valid endpoint members is unranked. Custom sectors are not NSE-published index levels.

## Personal lists and upgrading from v2.1

Use **Manage indices & lists** for the v2.1 custom sector and watchlist management features, including the optional Cyber Security example, CSV/TXT stock import, custom sector JSON backup, and My Stocks CSV backup. Stock Story reads the same localStorage keys when both pages are hosted at the same origin. Lists stay in the browser and are never changed by an NSE update. Reload the dashboard after editing a list (or switch back to the page); same-origin storage changes refresh open pages. They are not synchronized across browsers or different domains. Export backups from the old page and import into the new monitor page when migrating.

If your existing NSE Monitor v2.1 installation already contains newer data:
1. Stop the old local server, and back up the project and existing personal list exports.
2. Extract this new project in its own folder.
3. Copy the old, newer `data/constituents.json` and `data/price_history.json` into this project's data folder, replacing the bundled baseline only. Do not overwrite newer snapshots with older ones.
4. Run `python update_constituents.py --render-only` and then `python validate_snapshot.py` in the new folder.
5. Launch with the same browser and localhost port (8765) to access existing localStorage lists, or restore the saved backups from the NSE Monitor module.

## Remember last-used filters (v1.4.3)

Filter changes are saved automatically in browser local storage and restored on refresh or a later visit; no Save button is needed. This includes the Dashboard's universe, return period, ranking limits, date and RS period; Performance filters, timeline navigation, search and chart display options; Technical Overview date, RS/RSI sorting/search, volume universe, threshold and search; historical ranking scope, time windows, threshold, sort, search, table page and selected session; and Data Management category, index/constituent search, status, sort, personal-list search, selected sector, membership-change filters and Gainers & Losers filters.

The existing shared index/group selector still applies to both Performance and Technical Overview. Latest-session selections move forward when NSE data is refreshed; explicitly chosen past dates and custom ranges remain fixed while available. Invalid saved choices (e.g. removed sectors or unavailable dates) fall back safely to valid selections. The initial defaults are used on a first visit, and clearing site data or using another browser/device starts with that browser's own settings. Nothing is uploaded to NSE or GitHub as part of preference saving. The watchlist and custom-sector storage keys are unchanged.

## Refresh and hosting

**Update Prices** on Stock Story starts the same incremental official NSE archive downloader. **Update from NSE** in the monitor refreshes constituent lists. The existing local updater checks progress and regenerates both pages, validating their embedded data. If a download fails, verified cached data are retained. The default 800-day archive window does not mean prices already cached are re-downloaded each day. You can also run:
```
python update_prices.py
python update_constituents.py
python validate_snapshot.py
```

The test repository workflow is configured for automatic publication on pushes to the default master branch, 4:45 PM IST weekday refreshes, and manual Run workflow. Choose GitHub Actions as the repository's Pages source. Push-based publication uses the saved snapshots directly; scheduled/manual runs update the JSON snapshots, generate both pages, commit them, and deploy both. This separate test repository does not change the production Stock Story repository or custom domain. For a private dashboard, use private hosting; verify data redistribution rights before publishing.

A standard GitHub Pages URL provides a manual update workflow link. On a custom domain, use the repository's Actions tab. The HTML itself cannot trigger a remote NSE download without the configured backend/workflow.

## Developer files
- `index.template.html`: Stock Story interface; `stockstory_engine.js`: shared calculations; `stockstory_ui.js`: controls, chart and interactions.
- `nse-monitor.template.html`: existing v2.1 index/stock management interface.
- `update_constituents.py`, `update_prices.py`, `dashboard_server.py`: existing data engine, with rendering/serving integration for both views.
- `index.html`, `nse-monitor.html`: generated standalone outputs.
- `README-NSE-Monitor.md`: additional backend and NSE Monitor information.

Tests (Node is used for development tests, not for running the dashboard):
```
python validate_snapshot.py
python -m unittest -q test_prices.py test_constituent_history.py test_dashboard_server.py
node test_stockstory_engine.js
node test_stockstory_ui.js
node test_ui.js
```

## Stock Analysis (v2.0)
The new tab independently ranks the current Nifty 200 and Nifty 500 by the selected period (default 3M; Daily, Weekly, 1M, 3M, 6M, 1Y, YTD). Select any of the Top 20 for an individual report, or export the ranking and indicators as CSV. Filters persist locally. Price and returns use the NSE closing archive. Daily Upstox OHLC, where synchronized with the latest close, supplies intraday 52-week high/low, Wilder ADX(14), Supertrend(10,3), volume and longer indicator warm-up (up to four years). Hourly RSI(14) and MACD(12,26,9) use completed candles and reset across missing intervals. Monthly and weekly RSI include the latest available period, which may be unfinished. Data from providers can differ because of corporate actions and warm-up. Missing/stale data stays unverified; when no aligned OHLC exists, only close-based indicators and explicitly labeled closing-price high/low are shown.
The refresh uses the existing Upstox token and fetches only the deduplicated union of Top 20 ranked stocks across the supported periods and the two universes. Run `python stock_analysis_refresh.py` then `python update_constituents.py --render-only` locally. Rule scores are descriptive, not predictive or backtested. Support and resistance are calculated references from swing levels and averages; hypothetical stops and 1R/2R/3R targets are not orders or forecasts. Review provider terms before public redistribution.

## v2.1 — Google Apps Script scheduler
Five independently selectable workflow entrypoints share one serialized coordinator to avoid divergent data commits. Normal hourly runs collect candles, derive strategy signals, compute stock analysis and publish; daily runs additionally update NSE archives and momentum portfolios. See [Apps Script setup](apps-script/SETUP.md) and [Code.gs](apps-script/Code.gs). The existing schedule remains active until `APPS_SCRIPT_PRIMARY=true` is configured after verifying the external scheduler. Source freshness and run-stage outcomes are published as `data/update_status.json`. A successful deployment does not imply all market data is fresh; partial status and timestamps explicitly indicate missing data.

## Stock Story v4.0 — Research Workbench (Steps 7–27)

Open **Research Workbench** from the main navigation. Existing tabs, data files,
production strategy settings, scheduled jobs and all NSE/Upstox/Telegram/email
credentials remain unchanged. This is research and simulated paper trading, not
order execution.

### Backtest and validation
- Recorded signals: all four existing strategies as delivered to the persistent
  archive; the effective date is the latest IST date of the signal, observation,
  and first archival appearance. Backtests start at the NEXT verified session's
  close. This cannot recover historical signals that were never archived.
- Two independent reconstructed EOD research rules: 20-session closing high
  with a 50 DMA trend condition, and evolving monthly RSI cross. These are
  distinct from the original multi-timeframe OHLC strategy and monthly-candle
  rules; daily closes cannot reconstruct historical hourly signals.
- Exact original strategy portfolio replays remain in Portfolio Lab. Research
  Workbench tests a common next-close execution/exit model instead of replacing
  original replays or production paper records.
- Adjustable capital, slots, risk budget, notional sector cap, stop, target,
  trailing stop, activation, maximum holding period, estimated all-in fees and
  slippage per side. Closing signals trigger execution at the next verified
  close; not intraday touches. Quantity is integer shares sized at the modeled
  fill using a prior-equity notional budget. Sector exposure is a deterministic
  first alphabetical sectoral membership bucket, not economic sector
  classification. Gaps may exceed stop/risk estimates. Missing individual marks,
  sessions, filing coverage or capital-action quantity changes freeze affected
  positions rather than inventing fills. No taxes are guessed; enter an all-in
  estimated per-side percentage for costs.
- Uniform side-by-side comparisons: all, bullish, mixed, bearish and unknown
  prior-session regimes; independent portfolios by strategy. Default regime
  thresholds 60/40 and coverage 80%. Current membership is used for regime
  breadth. Optional **observed NSE change history** reconstructs membership
  backwards from a verified CSV baseline using observed additions/removals,
  conservatively excluding membership changes until after the observation day.
  This is not an authoritative effective-date constituent history; unavailable
  before the retained audit baseline. Current-cohort mode is survivorship-biased.
- Chronological three-fold rolling parameter comparison: grid stops 3/5/8% and
  targets 6/10/15%; choose only on the training period (five closed trades,
  complete marks, no open/review positions). Independent later test portfolio.
  If no usable training sample, no selected parameters. Optimization is not a
  recommendation or guarantee; multiple testing and limited data matter.
- Daily equity line, monthly returns, cash, closed/open trades, risk metrics,
  net P&L, fees, EOD MFE/MAE, sector exposure and open-position paired Pearson
  correlations (last 60 sessions, minimum 20). CSV exports. The comparison
  portfolios are independently funded; only the selected combined simulation
  shares one cash/position ledger. It is a replay, not a new permanent paper
  execution service. Prior paper-trade histories remain untouched.

### Research tools
- Leadership score (100 possible) uses RS vs Nifty 50, 3M top-20 consistency,
  D/W/M RSI, 20/50/200 DMA trend, relative volume and sector RS. No complete
  score unless all weights are available. Score weights are descriptive and
  have not been validated as a predictive model.
- Closing 20-session high, 252-session closing high, available-history closing
  high (NOT actual all-time high), 21/34 EMA crossover, Stage 2 proxy, return
  volatility contraction proxy, confirmed closing-low RSI divergence, closing
  base breakout, 20-session signed volume change (OBV delta). True OHLC inside
  bars and intraday highs are not inferred from closing-only data; use available
  breakout and stock-analysis candle coverage. No volume/delivery assumptions.
- Relative rotation history for sectors or a chosen stock, with RS and change
  in RS over selected comparison windows. Not a proprietary normalized RRG.
- Rule-based stock report, current Chartink link, existing corporate-action
  audit, optional imported fundamental and announcement rows with dates and
  source labels. Imports are local, user-supplied, not independently verified.
  Use the JSON example in the UI; automatic full announcements, fundamental
  provider and delivery data are not configured. A period date is not a verified
  publication timestamp and these imports cannot be used as causal backtest
  features.

### Automation and infrastructure
- `research_report.js` creates `data/research_report.json` atomically as part
  of website publication, with daily/WTD/MTD and previous completed week/month
  summaries, observed entry counts, and next-session 3M leadership watchlist
  for Nifty 200/500 where verification permits. No new NSE calls. Failed research
  report generation does not block the existing market data publication; displayed
  reports show their actual snapshot/generation time.
- Existing daily email and Telegram chart alerts continue. Optional
  `periodic_email: true` in the server alert profile adds deduplicated previous
  calendar-week/month emails at the first subsequent verified EOD update, not
  at a guaranteed Saturday time. Defaults off to avoid unexpected messages.
  `notification_frames` and `strategy_notification_types` (object keyed by
  strategy number, each an allowed type array) further narrow server alerts;
  the original allowed global types / strategy list still apply, including the
  existing failed-breakout suppression. Use Alerts profile export/commit.
- Preferences backup/restore across devices covers named local filters and
  personal lists; excludes credentials, imported financial data, alert dedup
  state and paper-trade records. Does not constitute cloud sync. Import is an
  explicit replacement of included keys, not a merge of personal lists.
- Existing retry schedules, workflow status, API failure and source freshness
  monitoring remain in Data Health. Git history provides version rollback for
  source files/data snapshots; no external backup service or new credentials
  needed. New research and realtime adapter unit checks gate publication.
- `realtime_adapter.py` is a tested provider-neutral, price-only candle
  aggregation contract for a future PRIVATE deployed streaming backend. It
  accepts aware exchange timestamps and externally verified session/bucket
  coverage, refuses unfinished buckets and invalidates disconnected or
  out-of-order buckets. Volume is null unless reconciled by a genuine provider
  OHLCV source. No Upstox network client or WebSocket credentials are exposed
  in the static frontend. Before live integration, verify the current Upstox
  authorized WebSocket protocol and subscription limits, select a private
  backend, implement reconnect/resubscribe with official completed-candle
  reconciliation, an exchange calendar/coverage receipt, secure secret storage,
  and signed/read-only feed publication. No hosting or paid service provisioned.

### Validation
Run `node test_research.js`, `python -m unittest test_realtime_adapter.py`,
`python -m unittest discover -p 'test_*.py'`, the standalone JS suites, and
the generated HTML integration harness `node test_stockstory_ui.js` against
the development snapshot. The harness' original exact price assertions are
intentionally tied to its local snapshot and are not run on live market data.
