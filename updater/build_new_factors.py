import re, html, json, bisect
from pathlib import Path
import pandas as pd
import numpy as np

BASE = Path(__file__).resolve().parent
P = BASE
data = json.load(open(BASE/'data/data.json', encoding='utf-8'))
B = pd.DataFrame(data['bliquidity'])
B['date'] = pd.to_datetime(B['date'])
B = B.sort_values('date').reset_index(drop=True)
F = pd.DataFrame(data['flikvid'])
F['date'] = pd.to_datetime(F['date'])
F = F.sort_values('date').reset_index(drop=True)
bmap = {d: i for i, d in enumerate(B['date'])}

def num(x):
    x = str(x).replace('\xa0','').replace(' ','').replace(',','.')
    try: return float(x)
    except: return None

# ---- required reserves from fresh CBR html ----
s = (BASE/'data/rr-full.html').read_text(encoding='utf-8', errors='ignore')
rows = []
for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', s, flags=re.S):
    cells = [' '.join(html.unescape(re.sub(r'<[^>]+>',' ',c)).split()) for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', tr, flags=re.S)]
    if cells and re.fullmatch(r'\d{2}\.\d{2}\.\d{4}', cells[0]) and len(cells) == 4:
        dmy = cells[0].split('.')
        rows.append((f'{dmy[2]}-{dmy[1]}-{dmy[0]}', num(cells[1]), num(cells[2]), num(cells[3])))
rr = pd.DataFrame(rows, columns=['start','avg_corr','uor','rr_account']).sort_values('start')
rr['start'] = pd.to_datetime(rr['start'])
rr['rr_total'] = rr['uor'] + rr['rr_account']
rr.to_csv(BASE/'data/required_reserves.csv', index=False, encoding='utf-8-sig')
print('rr rows', len(rr), 'last', rr.tail(3).to_string(index=False))

# forward fill rr_total onto F dates (backward as-of)
F2 = F[['date']].sort_values('date').copy()
F2 = pd.merge_asof(F2, rr[['start','rr_total']], left_on='date', right_on='start', direction='backward').drop(columns=['start'])
F2['d_rr_total'] = F2['rr_total'].diff()
F2.loc[F2.index[0], 'd_rr_total'] = 0.0
F2['d_rr_total'] = F2['d_rr_total'].fillna(0.0)
# effective B date = first B date strictly after factor date
bdates = list(B['date'])
def next_b(dt):
    j = bisect.bisect_right(bdates, dt)
    return bdates[j] if j < len(bdates) else None
F2['eff'] = [next_b(d) for d in F2['date']]
print('unmapped eff', F2['eff'].isna().sum())
rr_eff = {r['eff'].strftime('%Y-%m-%d'): float(r['d_rr_total']) for _, r in F2.iterrows() if r['eff'] is not None}

# ---- key rates from fresh CBR html ----
s = (BASE/'data/keyrate-raw.html').read_text(encoding='utf-8', errors='ignore')
krows = []
for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', s, flags=re.S):
    cells = [' '.join(html.unescape(re.sub(r'<[^>]+>',' ',c)).split()) for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', tr, flags=re.S)]
    if cells and re.fullmatch(r'\d{2}\.\d{2}\.\d{4}', cells[0]):
        dmy = cells[0].split('.')
        v = num(cells[1]) if len(cells) > 1 else None
        if v is not None:
            krows.append((pd.Timestamp(f'{dmy[2]}-{dmy[1]}-{dmy[0]}'), v))
kr = pd.DataFrame(krows, columns=['date','key_rate']).sort_values('date').drop_duplicates('date').reset_index(drop=True)
kr.to_csv(BASE/'data/key_rate.csv', index=False, encoding='utf-8-sig')
print('key rows', len(kr), 'last', kr.tail(3).to_string(index=False))
# map key rate to B dates (latest <= date)
Bk = pd.merge_asof(B[['date']].sort_values('date'), kr, on='date', direction='backward')
B = B.copy()
B['key'] = Bk['key_rate'].values
B['key'] = B['key'].ffill()

# ---- interest model (calendar daily, forward-filled balances) ----
# ensure columns exist with exact mapping: array DataFrame columns from data.json are v0..v13
bd = B[['date','v3','v4','v5','v6','v8','v9','v10','key']].copy()
bd.columns = ['date','claims_auctions_repo_fx','claims_auctions_secured','claims_sf_repo_fx','claims_sf_secured','deposits_auctions','deposits_sf','kobr','key']
bd['rate5'] = bd['key']; bd['rate6'] = bd['key']; bd['rate7'] = bd['key']+1; bd['rate8'] = bd['key']+1
bd['rate10'] = bd['key']; bd['rate11'] = np.maximum(bd['key']-1, 0); bd['rate12'] = bd['key']
cal = pd.DataFrame({'date': pd.date_range(bd['date'].min(), bd['date'].max(), freq='D')})
cal = pd.merge_asof(cal.sort_values('date'), bd, on='date', direction='forward').sort_values('date')
COL = {
 '5': ('claims_auctions_repo_fx','rate5'), '6': ('claims_auctions_secured','rate6'),
 '7': ('claims_sf_repo_fx','rate7'), '8': ('claims_sf_secured','rate8'),
 '10': ('deposits_auctions','rate10'), '11': ('deposits_sf','rate11'), '12': ('kobr','rate12')
}
cal['int_exp'] = 0.0; cal['int_inc'] = 0.0
for k,(bal,rate) in COL.items():
    v = cal[bal].fillna(0) * cal[rate].fillna(0) / 36500.0
    if k in ('5','6','7','8'): cal['int_exp'] += v
    else: cal['int_inc'] += v
cal['int_net'] = cal['int_inc'] - cal['int_exp']
cal['liq_factor'] = -cal['int_net']
out = cal[['date','int_exp','int_inc','int_net','liq_factor']].copy()
out.to_csv(BASE/'data/interest_daily.csv', index=False, encoding='utf-8-sig')
print('interest rows', len(out), out['date'].min().date(), out['date'].max().date())

# validate vs existing methodology interest_daily.csv on overlap
old = pd.read_csv(P/'data/interest_daily_old.csv', parse_dates=['date'])
m = out.merge(old, on='date', suffixes=('_new','_old'))
for c in ['int_exp','int_inc','liq_factor']:
    dmax = (m[c+'_new']-m[c+'_old']).abs().max()
    print('overlap', c, 'max diff', round(float(dmax),6), 'n', len(m))
# sample interest on F dates and map to eff
cal_map = {r['date'].strftime('%Y-%m-%d'): float(r['liq_factor']) for _,r in out.iterrows()}
int_eff = {}
for _, r in F2.iterrows():
    if r['eff'] is None: continue
    fd = r['date'].strftime('%Y-%m-%d')
    int_eff[r['eff'].strftime('%Y-%m-%d')] = cal_map.get(fd, 0.0)
# also rr_eff list aligned with factor dates/eff
new_factors = sorted(([d, round(rr_eff[d],4), round(int_eff.get(d,0.0),4)] for d in rr_eff), key=lambda x: x[0])
json.dump(new_factors, open(BASE/'data/new_factors.json','w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))
print('new_factors', len(new_factors), new_factors[0], new_factors[-3:])
# yearly sums 2021+ for sanity
nfd = pd.DataFrame(new_factors, columns=['eff','d_rr','int'])
nfd['date']=pd.to_datetime(nfd['eff']); nfd['year']=nfd['date'].dt.year
print(nfd.groupby('year')[['d_rr','int']].sum().round(1).to_string())
