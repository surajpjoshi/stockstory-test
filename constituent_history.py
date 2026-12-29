"""Record observed membership changes without treating failed reloads as removals."""
from __future__ import annotations
import hashlib
import json

def _key(value):
    return str(value or "").strip().upper()

def _identity_map(stocks):
    # Match first by symbol: a changed ISIN on an otherwise unchanged symbol
    # is not counted as a new index membership.
    result = {}
    for stock in stocks:
        symbol = _key(stock.get("symbol"))
        if symbol:
            result.setdefault(symbol, stock)
    return result

def _diff(previous, current):
    before, after = _identity_map(previous), _identity_map(current)
    deleted = {k: v for k, v in before.items() if k not in after}
    inserted = {k: v for k, v in after.items() if k not in before}
    # A unique matching ISIN among unmatched symbols is a symbol rename,
    # not an index addition/removal. Missing or ambiguous ISINs are not matched.
    def by_isin(rows):
        result = {}
        for k, row in rows.items():
            isin = _key(row.get("isin"))
            if isin:
                result.setdefault(isin, []).append(k)
        return result
    old_ids, new_ids = by_isin(deleted), by_isin(inserted)
    for isin in old_ids.keys() & new_ids.keys():
        if len(old_ids[isin]) == len(new_ids[isin]) == 1:
            deleted.pop(old_ids[isin][0])
            inserted.pop(new_ids[isin][0])
    return [("Added", inserted[k]) for k in sorted(inserted)] + [("Removed", deleted[k]) for k in sorted(deleted)]

def append_history(old, ordered, fallback_time):
    """Return existing history plus changes between comparable successful sources."""
    history = list(old.get("change_history", []))
    baseline = old.get("history_baseline_at") or old.get("generated_at") or fallback_time
    seen = {row["event_id"] for row in history}
    previous = {row["id"]: row for row in old.get("indices", [])}
    new_events = []
    for current in ordered:
        prior = previous.get(current["id"])
        if not prior or not prior.get("stocks") or not prior.get("last_verified"):
            continue
        if current.get("status") not in {"verified", "monthly"} or not current.get("stocks"):
            continue
        if current.get("last_verified") == prior.get("last_verified") and current.get("sha256") == prior.get("sha256"):
            continue
        # Different source kinds may differ in as-of date or completeness.
        # Establish a fresh baseline rather than recording spurious changes.
        kind = current.get("source_kind")
        if kind not in {"csv", "monthly_chart"} or kind != prior.get("source_kind"):
            continue
        if kind == "monthly_chart" and (not current.get("source_as_of") or not prior.get("source_as_of") or current["source_as_of"] < prior["source_as_of"]):
            continue
        for change, stock in _diff(prior["stocks"], current["stocks"]):
            observed = current.get("last_verified") or fallback_time
            identity = [current["id"], change, _key(stock.get("symbol")), _key(stock.get("isin")), observed, prior.get("sha256"), current.get("sha256")]
            event_id = hashlib.sha256(json.dumps(identity, ensure_ascii=False).encode()).hexdigest()
            if event_id in seen:
                continue
            seen.add(event_id)
            new_events.append({
                "event_id": event_id, "observed_at": observed, "change": change,
                "index_id": current["id"], "index_name": current["name"], "category": current["category"],
                "symbol": stock.get("symbol", ""), "company": stock.get("company", ""),
                "industry": stock.get("industry", ""), "series": stock.get("series", ""), "isin": stock.get("isin", ""),
                "source_kind": kind, "source_as_of": current.get("source_as_of"),
                "source_modified": current.get("source_modified"), "previous_count": len(prior["stocks"]), "current_count": len(current["stocks"]),
            })
    history.extend(new_events)
    history.sort(key=lambda r: (r["observed_at"], r["index_name"], r["symbol"], r["change"]), reverse=True)
    return history, baseline, new_events
