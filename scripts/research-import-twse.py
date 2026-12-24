"""Offline-only assembly of TWSE monthly index and aggregate activity records.

No fetching or redistribution. The index is not tradable; volume is a proxy.
Expected calendar gaps must have documented closure evidence before evaluation.
"""
import argparse
import calendar
import csv
from datetime import date
from decimal import Decimal
from hashlib import sha256
import json
from pathlib import Path
import re
from urllib.parse import urlparse


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_json(path, hashes):
    raw = path.read_bytes()
    require(len(raw) <= 1_000_000, f"Unexpected file size: {path.name}")
    hashes[path.name] = sha256(raw).hexdigest()
    return json.loads(raw)


def number(value, integer=False):
    require(isinstance(value, str) and re.fullmatch(r"(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.[0-9]+)?", value),
            f"Invalid numeric field: {value!r}")
    value = Decimal(value.replace(",", ""))
    require(value > 0 and (not integer or value == value.to_integral_value()), "Invalid price or share volume")
    return value


def month_codes(first, last):
    require(re.fullmatch(r"[0-9]{6}", first) and re.fullmatch(r"[0-9]{6}", last), "Expected YYYYMM")
    start = date(int(first[:4]), int(first[4:]), 1)
    end = date(int(last[:4]), int(last[4:]), 1)
    require(start <= end and (end.year-start.year)*12+end.month-start.month < 120, "Invalid month range")
    cursor = start
    while cursor <= end:
        yield cursor
        cursor = date(cursor.year+(cursor.month==12), cursor.month%12+1, 1)


def monthly(path, stamp, fields, hashes):
    obj = read_json(path, hashes)
    require(obj.get("stat") == "OK" and obj.get("date") == stamp+"01" and obj.get("fields") == fields,
            f"Wrong status, month or fields: {path.name}")
    rows = {}
    previous = ""
    for row in obj["data"]:
        require(isinstance(row, list) and len(row) == len(fields), f"Invalid row: {path.name}")
        raw_day = row[0]
        require(isinstance(raw_day, str) and re.fullmatch(r"[0-9]{4}/[0-9]{2}/[0-9]{2}", raw_day), "Invalid date")
        day = date.fromisoformat(raw_day.replace("/", "-")).isoformat()
        require(day.replace("-", "").startswith(stamp) and day > previous, f"Duplicate/out-of-order/out-of-month: {path.name}")
        rows[day] = row
        previous = day
    require(rows, f"No records: {path.name}")
    return rows


INDEX_FIELDS = ["Date", "Opening Index", "Highest Index", "Lowest Index", "Closing Index"]
VOLUME_FIELDS = ["Date", "Trade Volume", "Trade Value", "Transaction", "TAIEX", "Change"]


def assemble(source, first, last, evaluation_start, extra_closures=None):
    hashes = {}
    months = list(month_codes(first,last))
    holiday_dates = set()
    for year in sorted({m.year for m in months}):
        obj = read_json(source/f"calendar-{year}.json",hashes)
        require(str(obj.get("stat")).lower()=="ok" and obj.get("date")==f"{year}0101" and obj.get("fields")==["Date","Description"],
                f"Invalid calendar: {year}")
        for day, description in obj["data"]:
            require(date.fromisoformat(day).year==year and isinstance(description,str) and description.strip(), "Invalid calendar entry")
            holiday_dates.add(day)
    extras = {}
    if extra_closures:
        for record in read_json(extra_closures,hashes):
            day, evidence = date.fromisoformat(record["date"]).isoformat(), record["source"]
            url = urlparse(evidence)
            require(url.scheme=="https" and url.netloc and day not in extras and day not in holiday_dates, "Invalid duplicate or undocumented extra closure")
            extras[day]=evidence
    output = []
    used_extras = set()
    for month in months:
        stamp = month.strftime("%Y%m")
        idx = monthly(source/f"MI_5MINS_HIST-{stamp}.json",stamp,INDEX_FIELDS,hashes)
        vol = monthly(source/f"FMTQIK-{stamp}.json",stamp,VOLUME_FIELDS,hashes)
        require(idx.keys()==vol.keys(),f"Index/volume dates disagree: {stamp}")
        expected = {date(month.year,month.month,i).isoformat() for i in range(1,calendar.monthrange(month.year,month.month)[1]+1)
                    if date(month.year,month.month,i).weekday()<5}-holiday_dates
        used_extras |= expected & extras.keys()
        expected -= extras.keys()
        require(expected==idx.keys(),f"Calendar mismatch {stamp}: missing={sorted(expected-idx.keys())}; unexpected={sorted(idx.keys()-expected)}")
        for day, values in idx.items():
            o,h,l,c = map(number, values[1:])
            v=number(vol[day][1],integer=True)
            require(number(vol[day][4])==c,f"Index close mismatch: {day}")
            require(l<=min(o,c) and h>=max(o,c),f"Invalid OHLC: {day}")
            output.append((day,format(o,'f'),format(h,'f'),format(l,'f'),format(c,'f'),format(v,'f')))
    require(set(extras)==used_extras,"Extra closures outside expected ordinary weekdays")
    start = date.fromisoformat(evaluation_start).isoformat()
    require(sum(row[0]<start for row in output)>=220 and any(row[0]==start for row in output),"Require 220 prior sessions and exact evaluation-start trading date")
    end = months[-1]
    as_of=date(end.year+(end.month==12),end.month%12+1,1).isoformat()
    require(sum(row[0]>start for row in output)>=30,"Insufficient evaluation sessions")
    return output,hashes,extras,as_of


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("first")
    parser.add_argument("last")
    parser.add_argument("evaluation_start")
    parser.add_argument("--extra-closures",type=Path)
    a=parser.parse_args()
    rows,hashes,extras,as_of=assemble(a.source,a.first,a.last,a.evaluation_start,a.extra_closures)
    require(not a.output.exists(),"Output directory must be new (preserve earlier manifests)")
    a.output.mkdir(parents=True)
    file=a.output/"TAIEX.csv"
    with file.open("w",encoding="utf-8",newline="") as out:
        writer=csv.writer(out,lineterminator="\n")
        writer.writerow(["date","open","high","low","close","volume"])
        writer.writerows(rows)
    manifest={"version":1,"mode":"historical","asOf":as_of,"evaluationStart":a.evaluation_start,"assets":[{
        "symbol":"TWSE:TAIEX","file":file.name,"sha256":sha256(file.read_bytes()).hexdigest(),
        "source":"https://www.twse.com.tw/en/indices/taiex/mi-5min-hist.html",
        "permission":"Private own-use TWSE research only; source: Taiwan Stock Exchange and Securities and Futures Bureau, FSC, Taiwan; TAIEX Total Index Historical Data (11755), Daily Market Transaction Information (11672), Government Open Data License v1.0 https://data.gov.tw/en/license; historical own-use allowance https://www.twse.com.tw/en/products/information/qa.html. No redistribution of raw data.",
        "priceBasis":"published-price-index","instrumentType":"non-tradable-index","volumeBasis":"market-wide-share-volume-proxy"}]}
    (a.output/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf-8")
    (a.output/"source-hashes.json").write_text(json.dumps({"rawSha256":hashes,"extraClosureEvidence":extras,
        "rows":len(rows),"first":rows[0][0],"last":rows[-1][0]},indent=2)+"\n",encoding="utf-8")
    print(f"Prepared {len(rows)} reconciled index observations; no results evaluated.")


if __name__=="__main__":
    main()
