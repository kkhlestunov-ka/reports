import json
import os
from datetime import date
from pathlib import Path

base = Path(__file__).resolve().parent
out = Path(os.environ['REPORT_OUT']) if os.environ.get('REPORT_OUT') else base.parent / 'reports-site' / 'likvidnost-bankovskogo-sektora-2026.html'

d = json.load(open(base / 'data' / 'data.json', encoding='utf-8'))
newf = json.load(open(base / 'data' / 'new_factors.json', encoding='utf-8'))
reld = json.load(open(base / 'data' / 'rel_data.json', encoding='utf-8'))

def enc(rows, n):
    keys = ['v%d' % i for i in range(n)]
    parts = []
    for r in rows:
        parts.append('|'.join([r['date']] + ['%g' % r[k] for k in keys]))
    return json.dumps(parts, ensure_ascii=False, separators=(',', ':'))

blq = enc(d['bliquidity'], 14)
flk = enc(d['flikvid'], 8)
nfd = json.dumps([[r[0], r[1], r[2]] for r in newf], ensure_ascii=False, separators=(',', ':'))
oldf = json.dumps([l for l in open(base / 'data' / 'old_factors.txt', encoding='utf-8').read().split('\n') if l.strip()], ensure_ascii=False, separators=(',', ':'))
rel = json.dumps({k: sorted(reld[k].items()) for k in ('assets','m1','m2')}, ensure_ascii=False, separators=(',', ':'))

html = ''.join(open(base / f, encoding='utf-8').read() for f in ['tpl_head.html', 'tpl_body.html', 'tpl_js1.js', 'tpl_js2.js', 'tpl_js3.js'])
html = html.replace('__BLQ__', blq).replace('__FLK__', flk).replace('__NEWF__', nfd).replace('__OLDF__', oldf).replace('__REL__', rel)

def ru(iso):
    return iso[8:10] + '.' + iso[5:7] + '.' + iso[0:4]

blq_rows = d['bliquidity']; flk_rows = d['flikvid']
assets_keys = sorted(reld['assets']); m_keys = sorted(reld['m1'])
def ru_month(ym):
    return '01.' + ym[5:7] + '.' + ym[0:4]
repl = {
    '__LAST_RU__': ru(blq_rows[-1]['date']),
    '__BLQ_FIRST__': ru(blq_rows[0]['date']),
    '__BLQ_LAST__': ru(blq_rows[-1]['date']),
    '__BLQ_N__': f'{len(blq_rows):,}'.replace(',', ' '),
    '__FLK_FIRST__': ru(flk_rows[0]['date']),
    '__FLK_LAST__': ru(flk_rows[-1]['date']),
    '__FLK_N__': f'{len(flk_rows):,}'.replace(',', ' '),
    '__BUILD_DATE__': ru(blq_rows[-1]['date']),
    '__ASSETS_MONTH__': ru_month(assets_keys[-1]),
    '__MONEY_MONTH__': ru_month(m_keys[-1]),
}
for k, v in repl.items():
    html = html.replace(k, v)
open(out, 'w', encoding='utf-8').write(html)
print('written', out, len(html.encode('utf-8')), 'bytes')
