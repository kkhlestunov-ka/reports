import re
import json
import datetime
from pathlib import Path

import pandas as pd
import openpyxl

BASE = Path(__file__).resolve().parent
OUT = BASE / 'data' / 'rel_data.json'


def num(x):
    if x is None:
        return None
    s = str(x).replace('\xa0', '').replace(' ', '').replace(',', '.').strip()
    if s in ('', '-', '—'):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def parse_assets_old():
    wb = openpyxl.load_workbook(BASE / 'data/obs_tabl_old.xlsx', read_only=True, data_only=True)
    ws = wb['Активы - всего']
    rows = list(ws.iter_rows(values_only=True))
    hdr = rows[1]
    total = None
    for r in rows:
        if r and isinstance(r[0], str) and 'Итого активов' in r[0]:
            total = r
            break
    out = {}
    if total:
        for j, c in enumerate(hdr):
            if isinstance(c, datetime.datetime) and j < len(total):
                v = num(total[j])
                if v is not None:
                    out[c.date().isoformat()[:7]] = v
    wb.close()
    return out


def parse_assets_new():
    wb = openpyxl.load_workbook(BASE / 'data/obs_tabl.xlsx', read_only=True, data_only=True)
    ws = wb['Активы - всего']
    rows = list(ws.iter_rows(values_only=True))
    hdr = rows[3]
    total = None
    for r in rows:
        if any(isinstance(c, str) and 'Итого активов' in c for c in r[:4]):
            total = r
            break
    out = {}
    if total:
        for j, c in enumerate(hdr):
            if isinstance(c, datetime.datetime) and j < len(total):
                v = num(total[j])
                if v is not None:
                    out[c.date().isoformat()[:7]] = v
    wb.close()
    return out


def parse_money():
    wb = openpyxl.load_workbook(BASE / 'data/monetary_agg.xlsx', read_only=True, data_only=True)
    ws = wb['Денежные агрегаты']
    rows = list(ws.iter_rows(values_only=True))
    hdr = rows[0]
    def find(label):
        for r in rows:
            if r and isinstance(r[0], str) and label.lower() in r[0].lower().replace('\n', ' '):
                return r
        return None
    out = {'M1': {}, 'M2': {}}
    for key, label in (('M1', 'Денежный агрегат М1'), ('M2', 'Денежный агрегат М2')):
        r = find(label)
        if not r:
            continue
        for j, c in enumerate(hdr):
            if isinstance(c, datetime.datetime) and j < len(r):
                v = num(r[j])
                if v is not None:
                    out[key][c.date().isoformat()[:7]] = v
    wb.close()
    return out


def main():
    a_old = parse_assets_old()
    a_new = parse_assets_new()
    assets = {}
    # old file: 2008-02..2024-01; new file: 2016-02..latest. Prefer old where overlap for continuity?
    # check continuity: new differs slightly from old in overlap; use old through 2024-01, new after.
    for k, v in a_old.items():
        assets[k] = round(v, 3)
    new_added = 0
    for k, v in a_new.items():
        if k not in assets:
            assets[k] = round(v, 3)
            new_added += 1
    # if new has later data for a key also in old, keep old consistent series; report overlap
    money = parse_money()
    payload = {
        'assets': assets,
        'm1': {k: round(v, 1) for k, v in money['M1'].items()},
        'm2': {k: round(v, 1) for k, v in money['M2'].items()},
        'sources': {
            'assets_old': 'obs_tabl20c_do_20240101.xlsx',
            'assets_new': 'obs_tabl20c.xlsx',
            'money': 'monetary_agg.xlsx',
        },
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    ks = sorted(assets)
    print('assets', len(assets), ks[0], ks[-1], 'new_added', new_added)
    print('M1', len(payload['m1']), min(payload['m1']), max(payload['m1']))
    print('M2', len(payload['m2']), min(payload['m2']), max(payload['m2']))
    print('wrote', OUT)


if __name__ == '__main__':
    main()
