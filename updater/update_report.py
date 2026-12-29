#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Загрузка (обновление) данных с сайта Банка России и пересборка дашборда
«Ликвидность банковского сектора».

Использование:
    python3 update_report.py            # скачать свежие данные, пересобрать,
                                        # закоммитить и опубликовать при изменениях
    python3 update_report.py --no-push  # только скачать и пересобрать локально
    python3 update_report.py --pull     # сначала подтянуть изменения из git

Запускать из любой папки. Сеть: cbr.ru. Запускать вручную или из cron
(например, по будням в 11:00 и 16:00).
"""
import argparse
import datetime
import json
import os
import re
import subprocess
import sys
import urllib.parse
from pathlib import Path

BASE = Path(__file__).resolve().parent
DATA = BASE / 'data'
REPORTS = Path(os.environ['REPORTS_DIR']) if os.environ.get('REPORTS_DIR') else BASE.parent / 'reports-site'
REPORT_FILE = REPORTS / 'likvidnost-bankovskogo-sektora-2026.html'
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36'


def sh(cmd, cwd=None, check=True, capture=False):
    print('$', ' '.join(str(c) for c in cmd))
    r = subprocess.run(cmd, cwd=cwd, text=True, capture_output=capture, check=False)
    if check and r.returncode != 0:
        out = (r.stdout or '') + (r.stderr or '')
        raise RuntimeError(f"{' '.join(cmd)} failed ({r.returncode}):\n{out}")
    return r


def fetch(url, path, retries=3):
    last = None
    for i in range(retries):
        try:
            sep = '&' if '?' in url else '?'
            bust = f'{sep}_={int(datetime.datetime.now().timestamp() * 1000)}_{i}'
            r = subprocess.run(['curl', '-fsSL', '--compressed', '-A', UA, '-H', 'Accept-Language: ru-RU,ru;q=0.9',
                                '-H', 'Cache-Control: no-cache', '-H', 'Pragma: no-cache', url + bust],
                               text=False, capture_output=True, timeout=180)
            if r.returncode == 0 and len(r.stdout) > 5000:
                path.write_bytes(r.stdout)
                return True, f'ok {len(r.stdout)} bytes'
            last = f'exit {r.returncode}, {len(r.stdout)} bytes'
        except Exception as e:  # noqa
            last = str(e)
        print(f'  попытка {i+1} не удалась: {last}')
    return False, last


def parse_cbr_table(path):
    text = path.read_text(encoding='utf-8', errors='ignore')
    rows = re.findall(r'<tr[^>]*>(.*?)</tr>', text, flags=re.S)
    out = []
    for tr in rows:
        cells = re.findall(r'<td[^>]*>(.*?)</td>', tr, flags=re.S)
        if not cells:
            continue
        c0 = re.sub(r'<[^>]+>', '', cells[0]).strip()
        if not re.fullmatch(r'\d{2}\.\d{2}\.\d{4}', c0):
            continue
        vals = []
        for c in cells[1:]:
            t = re.sub(r'<[^>]+>', '', c).replace('\xa0', ' ').strip()
            vals.append(t)
        d, m, y = c0.split('.')
        out.append({'date': f'{y}-{m}-{d}', 'vals': vals})
    # de-duplicate by date (keep the later occurrence)
    seen = {}
    for r in out:
        seen[r['date']] = r['vals']
    out = [{'date': k, 'vals': v} for k, v in sorted(seen.items())]
    return out


def to_num(s):
    s = (s or '').replace('\xa0', '').replace(' ', '').replace(',', '.').replace('−', '-').strip()
    if s in ('', '-', '—'):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def parse_blquidity(path):
    rows = parse_cbr_table(path)
    out = []
    for r in rows:
        v = [to_num(x) for x in r['vals']]
        # страница может содержать служебные колонки; берём первые 14 числовых значений
        vals = [x if x is not None else 0.0 for x in v if x is not None] if len(v) < 14 else v[:14]
        while len(vals) < 14:
            vals.append(0.0)
        row = {'date': r['date']}
        for i, x in enumerate(vals[:14]):
            row[f'v{i}'] = x
        out.append(row)
    return out


def parse_flikvid(path):
    rows = parse_cbr_table(path)
    out = []
    for r in rows:
        vals = [to_num(x) for x in r['vals']]
        # текущая таблица факторов: дата + 8 числовых колонок
        vals = vals[:8]
        while len(vals) < 8:
            vals.append(None)
        row = {'date': r['date']}
        for i, x in enumerate(vals):
            row[f'v{i}'] = x
        out.append(row)
    return out


def report_data_date(path):
    """Дата последних данных (ISO) из уже опубликованного HTML-отчёта, или ''."""
    if not path.exists():
        return ''
    text = path.read_text(encoding='utf-8', errors='ignore')
    m = re.search(r'факт\s*·\s*на\s*(\d{2})\.(\d{2})\.(\d{4})', text)
    if not m:
        m = re.search(r'Данные на\s*(\d{2})\.(\d{2})\.(\d{4})', text)
    if not m:
        return ''
    return f'{m.group(3)}-{m.group(2)}-{m.group(1)}'


def update_index(data_date, pub_dm):
    """Обновляет карточку ликвидности и запись в ленте каталога index.html.

    data_date — дата последних данных ЦБ (YYYY-MM-DD), pub_dm — дата обновления
    в формате ДД.ММ для ленты. Возвращает True, если index.html изменился.
    """
    path = REPORTS / 'index.html'
    if not path.exists():
        print('Каталог: index.html не найден — пропускаю')
        return False
    html = path.read_text(encoding='utf-8')
    orig = html
    d_ru = f'{data_date[8:10]}.{data_date[5:7]}.{data_date[0:4]}'

    # 1) Дата данных в карточке ликвидности
    card_re = re.compile(
        r'(<a class="card[^"]*" href="likvidnost-bankovskogo-sektora-2026\.html">'
        r'[\s\S]*?данные на <b>)\d{2}\.\d{2}\.\d{4}(</b>)'
    )
    html, n = card_re.subn(lambda m: m.group(1) + d_ru + m.group(2), html, count=1)
    if not n:
        print('Каталог: не найдена дата в карточке ликвидности')

    # 2) Запись в ленте обновлений: дата обновления и перенос на первое место
    link = ('<a class="upd" href="likvidnost-bankovskogo-sektora-2026.html">'
            f'<time>{pub_dm}</time><span>Ликвидность банковского сектора</span></a>')
    feed_re = re.compile(r'(<div class="feed">\n)([\s\S]*?)(\n[ \t]*</div>)')
    fm = feed_re.search(html)
    if not fm:
        print('Каталог: не найден блок .feed — лента не обновлена')
    else:
        inner = fm.group(2)
        entries = re.findall(r'<a class="upd" [^\n]*?</a>', inner)
        if not entries:
            print('Каталог: в ленте не найдены записи — лента не обновлена')
        else:
            indent = re.match(r'[ \t]*', inner).group(0) or '        '
            rest = [e for e in entries if 'href="likvidnost-bankovskogo-sektora-2026.html"' not in e]
            new_inner = '\n'.join(indent + e for e in [link] + rest)
            html = html[:fm.start(2)] + new_inner + html[fm.end(2):]

    if html != orig:
        path.write_text(html, encoding='utf-8')
        print('Каталог обновлён: index.html, данные на', d_ru, ', лента', pub_dm)
        return True
    print('Каталог: изменений нет')
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--no-push', action='store_true', help='не коммитить и не публиковать')
    ap.add_argument('--pull', action='store_true', help='перед обновлением подтянуть git pull')
    args = ap.parse_args()

    DATA.mkdir(parents=True, exist_ok=True)
    today = datetime.date.today()
    to = today.strftime('%d.%m.%Y')

    if args.pull and (REPORTS / '.git').exists():
        sh(['git', 'pull', '--ff-only'], cwd=REPORTS, check=False)

    # 1. Основные ряды ЦБ
    jobs = [
        (f'https://cbr.ru/hd_base/bliquidity/?UniDbQuery.Posted=True&UniDbQuery.From=01.01.2014&UniDbQuery.To={to}', DATA / 'bliquidity-raw.html'),
        (f'https://cbr.ru/statistics/flikvid/?UniDbQuery.Posted=True&UniDbQuery.From=11.01.2021&UniDbQuery.To={to}', DATA / 'flikvid-raw.html'),
        (f'https://cbr.ru/hd_base/RReserves/?UniDbQuery.Posted=True&UniDbQuery.From=10.12.2010&UniDbQuery.To={to}', DATA / 'rr-full.html'),
        (f'https://cbr.ru/hd_base/KeyRate/?UniDbQuery.Posted=True&UniDbQuery.From=01.01.2000&UniDbQuery.To={to}', DATA / 'keyrate-raw.html'),
        ('https://cbr.ru/Content/Document/File/115862/obs_tabl20%D1%81.xlsx', DATA / 'obs_tabl.xlsx'),
        ('https://cbr.ru/Content/Document/File/159608/obs_tabl20c_do_20240101.xlsx', DATA / 'obs_tabl_old.xlsx'),
        ('https://cbr.ru/vfs/statistics/credit_statistics/monetary_agg.xlsx', DATA / 'monetary_agg.xlsx'),
    ]
    failures = []
    for url, path in jobs:
        ok, msg = fetch(url, path)
        print(('OK   ' if ok else 'FAIL '), path.name, msg)
        if not ok:
            failures.append(path.name)
    # Если не скачались ключевые ряды ЦБ — мягко пропускаем запуск (без ошибки),
    # чтобы workflow не краснел из-за недоступности cbr.ru; следующий запуск повторит попытку.
    bad_core = [f for f in ('bliquidity-raw.html', 'flikvid-raw.html') if f in failures]
    if bad_core:
        print('Не удалось скачать данные ЦБ:', bad_core, '— новых данных пока нет, пропускаю обновление')
        return
    if failures:
        print('Не удалось скачать:', failures, '— используем прежние файлы')

    # 2. Пересобрать data/data.json (bliquidity и flikvid)
    blq = parse_blquidity(DATA / 'bliquidity-raw.html')
    flk = parse_flikvid(DATA / 'flikvid-raw.html')
    # защита от пустого/битого скачивания: мягко пропускаем, без падения
    if len(blq) < 100 or len(flk) < 100:
        print(f'Данные ЦБ неполные (bliquidity: {len(blq)} строк, flikvid: {len(flk)} строк) — новых данных пока нет, пропускаю обновление')
        return
    # Защита от отката: ЦБ (через кэш/DDoS-Guard) иногда отдаёт страницу старше уже опубликованной.
    # data.json в репозитории может отставать (его не коммитит workflow), поэтому сверяемся
    # с датой, записанной в самом опубликованном отчёте. Мягкий пропуск: без публикации и без падения.
    published_last = report_data_date(REPORT_FILE)
    if published_last and blq[-1]['date'] < published_last:
        print(f'bliquidity: скачанные данные ({blq[-1]["date"]}) старше уже опубликованных ({published_last}) — '
              f'вероятно, кэш ЦБ; новых данных пока нет, пропускаю обновление')
        return
    old = json.load(open(DATA / 'data.json', encoding='utf-8')) if (DATA / 'data.json').exists() else {}
    for name, new_rows in (('bliquidity', blq), ('flikvid', flk)):
        prev = old.get(name) or []
        prev_last = prev[-1]['date'] if prev else ''
        new_last = new_rows[-1]['date']
        print(f'{name}: {len(prev)} -> {len(new_rows)} строк, последняя дата {prev_last} -> {new_last}')
        if prev and new_last < prev_last:
            print(f'{name}: скачанные данные устарели ({new_last} < {prev_last}) — вероятно, кэш ЦБ; '
                  f'новых данных пока нет, пропускаю обновление')
            return
    json.dump({'bliquidity': blq, 'flikvid': flk}, open(DATA / 'data.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

    # 3. Факторы, относительные величины, сборка
    steps = [
        [sys.executable, str(BASE / 'build_new_factors.py')],
        [sys.executable, str(BASE / 'build_old_factors.py')],
        [sys.executable, str(BASE / 'build_rel_data.py')],
        [sys.executable, str(BASE / 'build.py')],
    ]
    for cmd in steps:
        r = sh(cmd, cwd=BASE, check=False, capture=True)
        print(r.stdout[-1500:] if r.stdout else '')
        if r.returncode != 0:
            print(r.stderr[-3000:])
            raise SystemExit(f'Шаг не выполнен: {cmd}')
    print('Пересобрано:', REPORT_FILE)

    # 4. Каталог: дата в карточке и запись в ленте index.html
    msk_now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3)))
    update_index(blq[-1]['date'], msk_now.strftime('%d.%m'))

    # 5. Публикация
    if args.no_push:
        return
    if not (REPORTS / '.git').exists():
        print('reports-site не является git-репозиторием — пропускаю публикацию')
        return
    st = sh(['git', 'status', '--short'], cwd=REPORTS, capture=True).stdout.strip()
    report_changed = REPORT_FILE.name in st
    index_changed = 'index.html' in st
    if not report_changed and not index_changed:
        print('Отчёт не изменился — публикация не требуется')
        return
    sh(['git', 'add', REPORT_FILE.name, 'index.html'], cwd=REPORTS)
    msg = (f'Auto-update report from CBR data ({today.isoformat()})' if report_changed
           else f'Update catalog for liquidity dashboard ({today.isoformat()})')
    sh(['git', 'commit', '-m', msg], cwd=REPORTS)
    sh(['git', 'push', 'origin', 'main'], cwd=REPORTS)
    print('Опубликовано на GitHub Pages: https://kkhlestunov-ka.github.io/reports/likvidnost-bankovskogo-sektora-2026.html')


if __name__ == '__main__':
    main()
