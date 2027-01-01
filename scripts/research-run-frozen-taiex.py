"""One fixed, read-only research experiment; no provider rows or ledgers in logs.

Uses official public HTTPS sources and disposable local storage. No credentials,
trades, production calls, or artifact uploads. The prior reconciled training CSV
must match its December 24 SHA-256 before reserving any new evaluation data.
"""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile
import time
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://www.twse.com.tw/rwd/en/'
PRIOR_SHA = '26123f9c26da0496cf964d6b6c0b077e16e8017452405ed0a4ec8ddde417202d'
CLOSURES = [
    ('2023-08-03', 'https://indexes.nikkei.co.jp/nkave/archives/news/20230803E_1.pdf'),
    ('2024-07-24', 'https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d6906d4d340190df8417010172.pdf'),
    ('2024-07-25', 'https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d6906d4d340190e4a5910c0176.pdf'),
    ('2024-10-02', 'https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d69236c2e3019248073ed90050.pdf'),
    ('2024-10-03', 'https://wwwc.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d69236c2e301924d2419e70054.pdf'),
    ('2024-10-31', 'https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d69236c2e30192dd523eb10329.pdf'),
]

# Extraordinary closures independently confirmed by the Taiwan Futures Exchange
# and cash-market reports. Never infer a closure solely from missing prices.
CLOSURES_2026 = [
    ('2026-07-10', 'https://www.taifex.com.tw/enl/eng11/newsDetail?idx=10470&newsType=1'),
    ('2026-10-23', 'https://www.taifex.com.tw/enl/eng11/announcement'),
]
# Cash-market corroboration: Taiwan News, 2026-07-10
# https://www.taiwannews.com.tw/news/6398723
# Reuters, 2026-10-23
# https://www.marketscreener.com/news/taiwan-shuts-down-ahead-of-weakening-typhoon-champi-hundreds-of-flights-cancelled-ce785cdede88f420

def write_closures(path, records, already_closed=()):
    path.write_text(json.dumps([{'date':d,'source':s} for d,s in records if d not in already_closed]), encoding='utf-8')


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def fetch(raw, filename, endpoint, stamp):
    url = f'{BASE}{endpoint}?date={stamp}&response=json'
    for attempt in range(2):
        try:
            with urlopen(Request(url, headers={'User-Agent':'MomentumVelo research (public market data)', 'Accept':'application/json'}), timeout=12) as res:
                if not res.geturl().startswith(('https://www.twse.com.tw/', 'https://wwwc.twse.com.tw/')):
                    raise ValueError('unexpected redirect')
                content = res.read(1000001)
            if len(content) > 1000000:
                raise ValueError('unexpected file size')
            value = json.loads(content)
            if not isinstance(value, dict) or str(value.get('stat')).lower() != 'ok' or value.get('date') != stamp:
                raise ValueError('unexpected status or date')
            (raw / filename).write_bytes(content)
            time.sleep(1)
            return
        except (OSError, ValueError, UnicodeError) as exc:
            if attempt == 1:
                raise RuntimeError(f'Official fetch failed: {filename} ({type(exc).__name__})') from None
            time.sleep(4)


def acquire_year(raw, year, last_month=12):
    fetch(raw, f'calendar-{year}.json', 'holidaySchedule/holidaySchedule', f'{year}0101')
    for month in range(1, last_month+1):
        ym = f'{year}{month:02d}'
        for name, endpoint in [('MI_5MINS_HIST','TAIEX/MI_5MINS_HIST'),('FMTQIK','afterTrading/FMTQIK')]:
            fetch(raw, f'{name}-{ym}.json', endpoint, f'{ym}01')
    print(f'Official monthly files retrieved for {year} ({last_month} months); contents not logged.', flush=True)


def prepare(raw, dest, first, last, start, closures):
    result = subprocess.run(['python3', str(ROOT/'scripts/research-import-twse.py'), str(raw), str(dest), first, last, start, '--extra-closures', str(closures)], capture_output=True, text=True, timeout=60)
    if result.returncode:
        # Only the importer's strict calendar diagnostics may leave the workspace.
        match = re.search(r'Calendar mismatch \d{6}: missing=\[[\d\-\x27, ]*\]; unexpected=\[[\d\-\x27, ]*\]', result.stderr)
        raise RuntimeError('Data reconciliation failed' + (': '+match.group(0) if match else '; no raw error or values logged'))
    print(result.stdout.strip(), flush=True)


def metrics(model):
    result = {d: {k: model[d][k] for k in ('tp','fp','fn','tn','precision','recall')} for d in ('up','down')}
    result['alerts'] = model['trades']
    result['hits'] = result['up']['tp'] + result['down']['tp']
    result['falseAlerts'] = result['up']['fp'] + result['down']['fp']
    result['overallPrecision'] = result['hits']/result['alerts'] if result['alerts'] else None
    return result


def summarize(report):
    assert report['dataMode'] == 'historical' and report['evaluationStart'] == '2026-01-02' and report['asOf'] == '2026-12-01'
    assert len(report['assets']) == 1
    asset = report['assets'][0]
    assert asset['symbol'] == 'TWSE:TAIEX' and asset['actualEvaluationStart'] == '2026-01-02' and asset['returnsAreExecutable'] is False
    offsets = []
    for idx, (fixed, adaptive, relative) in enumerate(zip(asset['offsets'], asset['adaptiveAudit']['offsets'], asset['relativeAudit']['offsets'], strict=True)):
        assert fixed['offset'] == adaptive['offset'] == relative['offset'] == idx
        assert fixed['windows'] == adaptive['windows'] == relative['windows'] and fixed['targetCounts'] == adaptive['targetCounts'] == relative['targetCounts']
        offsets.append({'offset':idx, 'windows':fixed['windows'], 'targetCounts':fixed['targetCounts'], 'fixed':metrics(fixed['results']['candidate']), 'adaptive':metrics(adaptive['results']['candidate']), 'relative':metrics(relative['results']['candidate']), 'momentum3':metrics(fixed['results']['momentum3']), 'alwaysUp':metrics(fixed['results']['alwaysUp']), 'alwaysDown':metrics(fixed['results']['alwaysDown']), 'noSignal':metrics(fixed['results']['noSignal']), 'adaptiveReasons':adaptive['decisionReasons'], 'relativeReasons':relative['decisionReasons']})
    primary = offsets[0]
    r, baseline = primary['relative'], primary['momentum3']
    preliminary = r['alerts'] >= 10 and r['hits'] >= 5 and baseline['overallPrecision'] is not None and r['overallPrecision'] > baseline['overallPrecision']
    return {'status':'experimental-unvalidated', 'instrument':'non-tradable price index, market-wide activity proxy', 'asOf':report['asOf'], 'evaluationStart':asset['actualEvaluationStart'], 'rows':asset['rows'], 'firstDate':asset['firstDate'], 'lastDate':asset['lastDate'], 'csvSha256':asset['sha256'], 'manifestSha256':report['manifestSha256'], 'primaryOffset':0, 'preliminaryOperationalCriterionMet':preliminary, 'offsets':offsets}


def main():
    with tempfile.TemporaryDirectory(prefix='taiex-frozen-') as name:
        directory = Path(name)
        raw = directory/'raw'
        raw.mkdir()
        closures = directory/'extra-closures.json'
        write_closures(closures, CLOSURES)
        for year in (2023, 2024, 2025):
            acquire_year(raw, year)
        prior = directory/'prior'
        prepare(raw, prior, '202301','202512','2024-01-02',closures)
        if sha(prior/'TAIEX.csv') != PRIOR_SHA:
            raise RuntimeError('Prior reconciled series hash changed; stop before 2026 retrieval')
        print('Prior 724-session CSV SHA-256 verified against frozen December 24 record.', flush=True)
        acquire_year(raw, 2026, 11)
        full = directory/'full'
        # The prior training CSV remains unchanged. Only the full-period
        # calendar gets the separately evidenced 2026 closures. If the official
        # calendar has already incorporated one, don't duplicate it.
        calendar_2026 = json.loads((raw/'calendar-2026.json').read_text())
        already_closed = {row[0] for row in calendar_2026['data']}
        additional_closures = directory/'extra-closures-full.json'
        write_closures(additional_closures, CLOSURES + CLOSURES_2026, already_closed)
        prepare(raw, full, '202301','202611','2026-01-02',additional_closures)
        result = subprocess.run(['node',str(ROOT/'scripts/research-execution-cli.cjs'),str(full/'manifest.json')], capture_output=True, timeout=180)
        if result.returncode:
            raise RuntimeError('Frozen evaluator failed; no data or ledger logged')
        summary = summarize(json.loads(result.stdout))
        summary['reportSha256'] = hashlib.sha256(result.stdout).hexdigest()
        provenance = json.loads((full/'source-hashes.json').read_text())
        summary['sourceHashes'] = provenance['rawSha256']
        summary['extraClosureEvidence'] = provenance['extraClosureEvidence']
        print('FROZEN_RESEARCH_AGGREGATE=' + json.dumps(summary, separators=(',',':'), allow_nan=False), flush=True)
        # Temporary directory removes raw records, manifests and decision-ledger output.


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, ValueError, OSError, subprocess.SubprocessError, AssertionError, KeyError) as exc:
        if isinstance(exc, RuntimeError):
            print(str(exc), flush=True)
        else:
            print(f'Experiment failed ({type(exc).__name__}); no raw values logged.', flush=True)
        raise SystemExit(1) from None
