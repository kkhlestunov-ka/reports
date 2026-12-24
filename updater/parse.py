import re, csv, json, sys

def cells(html):
    return [re.sub(r'\s+',' ',re.sub(r'<[^>]+>','',c)).strip() for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', html, flags=re.S)]

def num(s):
    s=s.replace('\xa0',' ').replace(' ','').replace(',','.').replace('−','-')
    if s in ('','-','—'): return None
    try: return float(s)
    except ValueError: return None

def parse(path, expected):
    s=open(path,encoding='utf-8',errors='ignore').read()
    rows=re.findall(r'<tr[^>]*>.*?</tr>', s, flags=re.S)
    out=[]
    for r in rows:
        c=cells(r)
        if c and re.fullmatch(r'\d{2}\.\d{2}\.\d{4}', c[0]) and len(c)==expected:
            d,m,y=c[0].split('.')
            out.append({'date': f'{y}-{m}-{d}'} | {'v%d'%i:num(v) for i,v in enumerate(c[1:])})
    out.sort(key=lambda r: r['date'])
    return out

blq=parse('data/bliquidity-raw.html', 15)
flk=parse('data/flikvid-raw.html', 9)
print('blq rows', len(blq), blq[0]['date'], '..', blq[-1]['date'])
print('flk rows', len(flk), flk[0]['date'], '..', flk[-1]['date'])
print('blq last:', blq[-1])
print('flk last:', flk[-1])
json.dump({'bliquidity':blq,'flikvid':flk}, open('data/data.json','w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))
print('wrote data/data.json')
