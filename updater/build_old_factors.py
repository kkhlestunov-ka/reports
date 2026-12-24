import re, html, json, bisect
import pandas as pd, numpy as np
from pathlib import Path
BASE = Path(__file__).resolve().parent

def parse_old(fn, expected):
    s = (BASE/'data'/fn).read_text(encoding='utf-8', errors='ignore')
    tbl = re.search(r'<table.*?</table>', s, flags=re.S).group(0)
    rows = []
    def num(x):
        x = x.replace('\xa0','').replace(' ','').replace(',','.')
        try: return float(x)
        except: return None
    for tr in re.findall(r'<tr[^>]*>.*?</tr>', tbl, flags=re.S):
        cells = [' '.join(html.unescape(re.sub(r'<[^>]+>',' ',c)).split()) for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', tr, flags=re.S)]
        if cells and re.fullmatch(r'\d{2}\.\d{2}\.\d{4}', cells[0]) and len(cells) == expected:
            dmy = cells[0].split('.')
            rows.append([f'{dmy[2]}-{dmy[1]}-{dmy[0]}'] + [num(x) for x in cells[1:]])
    return pd.DataFrame(rows, columns=['date'] + [f'c{i}' for i in range(expected-1)]).sort_values('date').reset_index(drop=True)

o11 = parse_old('flikvid-2011-2017.html', 6)   # 2011-01-11..2017-02-27: cash, RP, reserve_reg, CBRFX, CBops
o17 = parse_old('flikvid-old-2017-2020.html', 10) # 2017-01-09..2020-12-31: cash, RP, debt, dep, repo, minfin, reserve_reg, CBRFX, CBops

a = o11[o11['date'] < '2017-01-09'].copy()
a['debt'] = 0.0; a['dep'] = 0.0; a['repo'] = 0.0; a['minfin'] = 0.0
a['cash'] = a['c0']; a['rp'] = a['c1']; a['reserve_reg'] = a['c2']; a['cbrfx'] = a['c3']; a['cbops'] = a['c4']
b = o17[o17['date'] >= '2017-01-09'].copy()
b['cash'] = b['c0']; b['rp'] = b['c1']; b['debt'] = b['c2']; b['dep'] = b['c3']; b['repo'] = b['c4']; b['minfin'] = b['c5']; b['reserve_reg'] = b['c6']; b['cbrfx'] = b['c7']; b['cbops'] = b['c8']
old = pd.concat([a, b])[['date','cash','rp','debt','dep','repo','minfin','reserve_reg','cbrfx','cbops']].sort_values('date').reset_index(drop=True)
old = old[old['date'] >= '2014-01-01'].reset_index(drop=True)
print('old rows', len(old), old['date'].min(), old['date'].max())

data = json.load(open(BASE/'data/data.json', encoding='utf-8'))
B = pd.DataFrame(data['bliquidity'])
B['date'] = pd.to_datetime(B['date']); B = B.sort_values('date').reset_index(drop=True)
bdates = list(B['date'].dt.strftime('%Y-%m-%d')); bidx = {x: i for i, x in enumerate(bdates)}
old['eff'] = [bdates[bisect.bisect_right(bdates, d)] if bisect.bisect_right(bdates, d) < len(bdates) else None for d in old['date']]

# reserves: rr_total forward fill from RReserves, delta on old factor dates (same convention as current factors)
rr = pd.read_csv(BASE/'data/required_reserves.csv')
rr['start'] = rr['start'].astype(str).str[:10]
rr['rr_total'] = rr['uor'] + rr['rr_account']
rrd = rr['start'].tolist(); rrv = rr['rr_total'].tolist()
def rr_at(dt):
    j = bisect.bisect_right(rrd, dt) - 1
    return rrv[j] if j >= 0 else None
old['rr_t'] = [rr_at(d) for d in old['date']]
old['d_rr'] = old['rr_t'].diff()
old.loc[old.index[0], 'd_rr'] = 0.0

# interest: calendar model, liq_factor on factor date
intd = pd.read_csv(BASE/'data/interest_daily.csv')
intd['date'] = intd['date'].astype(str).str[:10]
imap = dict(zip(intd['date'], intd['liq_factor']))
old['int_f'] = old['date'].map(imap).fillna(0.0)

# effective B date daily values
old['d_def'] = [B.loc[bidx[e],'v0'] - B.loc[bidx[e]-1,'v0'] if (e is not None and bidx[e] > 0) else None for e in old['eff']]
old['d_corr'] = [B.loc[bidx[e],'v12'] - B.loc[bidx[e]-1,'v12'] if (e is not None and bidx[e] > 0) else None for e in old['eff']]
old = old.dropna(subset=['eff','d_def','d_corr']).reset_index(drop=True)

# sanity: old reserve_reg is not ΔRR (it is a small accrual/regulation item); keep it as part of residual
old['res_def'] = old['d_def'] - (-old['cash'] - old['rp'] - old['cbrfx'] + old['d_rr'] + old['int_f'])
old['res_corr'] = old['d_corr'] - (old['cash'] + old['rp'] + old['cbrfx'] + old['cbops'])
print('res_def sums by year:')
print(old.assign(y=old['date'].str[:4]).groupby('y')['res_def'].agg(['sum','std']).round(1).to_string())
print('res_corr sums by year:')
print(old.assign(y=old['date'].str[:4]).groupby('y')['res_corr'].agg(['sum','std']).round(1).to_string())

# output compact rows: eff|date|cash|rp|debt|dep|repo|minfin|cbrfx|cbops|reserve_reg|d_rr|int_f
parts = []
for _, r in old.iterrows():
    vals = [r['eff'], r['date'], r['cash'], r['rp'], r['debt'], r['dep'], r['repo'], r['minfin'], r['cbrfx'], r['cbops'], r['reserve_reg'], r['d_rr'], r['int_f']]
    parts.append('|'.join([vals[0], vals[1]] + ['%.4g' % v for v in vals[2:]]))
(BASE/'data/old_factors.txt').write_text('\n'.join(parts), encoding='utf-8')
print('written old_factors.txt', len(parts))
print(old.head(3).to_string(index=False))
print(old.tail(3).to_string(index=False))
