#!/usr/bin/env python3
"""Carimba a versão do Simula antes de publicar.

Grava a mesma versão em index.html (constante VERSAO e "?v=" dos arquivos js/) e em
versao.json. A página aberta compara as duas e avisa quando há versão nova.
Uso: python3 ferramentas/versao.py
"""
import datetime, json, pathlib, re, zoneinfo
raiz = pathlib.Path(__file__).resolve().parent.parent
v = datetime.datetime.now(zoneinfo.ZoneInfo('America/Fortaleza')).strftime('%Y%m%d-%H%M')
p = raiz / 'index.html'
s = p.read_text(encoding='utf-8')
s, n = re.subn(r"const VERSAO='[^']*';", f"const VERSAO='{v}';", s)
assert n == 1, 'VERSAO não encontrada em index.html'
s, m = re.subn(r'(<script src="js/[\w-]+\.js)(\?v=[\w-]*)?"', rf'\1?v={v}"', s)
assert m >= 5, 'scripts js/ não encontrados'
p.write_text(s, encoding='utf-8')
(raiz / 'versao.json').write_text(json.dumps({'v': v}) + '\n', encoding='utf-8')
print(v)
