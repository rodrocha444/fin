#!/usr/bin/env python3
"""Converte o dump JSON do Supabase (execute_sql) em SQL para D1.
Uso: python3 scripts/supabase_to_d1.py <dump.txt> <saida.sql>
O arquivo de saída contém hashes de senha: NÃO versionar (está no .gitignore)."""
import json, re, sys, sqlite3

raw = open(sys.argv[1]).read()
m = re.search(r'<untrusted-data-[^>]+>\s*(.*?)\s*</untrusted-data-', raw, re.S)
payload = m.group(1) if m else raw
# o tool pode devolver string JSON escapada dentro de {"result": "..."}
try:
    obj = json.loads(payload)
except Exception:
    obj = json.loads(json.loads(raw)['result'].split('>\n',1)[1].rsplit('\n</untrusted',1)[0])
d = obj[0]['d'] if isinstance(obj, list) else obj

sys.path.insert(0, '.')
schema = open('migrations/0002_fin_tables.sql').read()
cols = {}
for t in re.finditer(r'CREATE TABLE IF NOT EXISTS (\w+) \((.*?)\n\);', schema, re.S):
    names = [l.strip().split()[0] for l in re.split(r',\n|\n', t.group(2)) if l.strip() and not l.strip().startswith('PRIMARY')]
    # colunas inline (separadas por ', ')
    flat = []
    for l in t.group(2).split('\n'):
        for part in re.split(r',\s(?=[a-z_]+ (?:TEXT|REAL|INTEGER))', l.strip().rstrip(',')):
            if part: flat.append(part.split()[0])
    cols[t.group(1)] = flat
bools = {'is_active','is_hidden','is_system','cleared','is_scheduled_projection'}

def q(v):
    if v is None: return 'NULL'
    if isinstance(v, bool): return '1' if v else '0'
    if isinstance(v, (int, float)): return repr(v)
    return "'" + str(v).replace("'", "''") + "'"

from datetime import datetime, timezone
TS_RE = re.compile(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}(:?\d{2})?)?$')
def iso(v):
    # normaliza p/ YYYY-MM-DDTHH:MM:SS.mmmZ (comparação lexicográfica consistente com toISOString())
    if isinstance(v, str) and TS_RE.match(v):
        dt = datetime.fromisoformat(v.replace('Z', '+00:00'))
        if dt.tzinfo is None: dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.') + f'{dt.microsecond // 1000:03d}Z'
    return v

out = ['PRAGMA foreign_keys = OFF;']
users = d['users'] or []
for u in users:
    name = ((u.get('meta') or {}).get('name')) or u['email'].split('@')[0]
    ts = q(iso(u['created_at']))
    out.append(f'INSERT OR REPLACE INTO "user" (id,name,email,emailVerified,image,createdAt,updatedAt) VALUES ({q(u["id"])},{q(name)},{q(u["email"].lower())},{1 if u.get("confirmed") else 0},NULL,{ts},{ts});')
    if u.get('hash'):
        out.append(f'INSERT OR REPLACE INTO "account" (id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES ({q("acc_"+u["id"])},{q(u["id"])},\'credential\',{q(u["id"])},{q(u["hash"])},{ts},{ts});')
n = 0
for t, tcols in cols.items():
    for r in d.get(t) or []:
        vals = []
        for c in tcols:
            v = r.get(c)
            if c in bools and v is not None: v = bool(v)
            v = iso(v)
            vals.append(q(v))
        out.append(f'INSERT OR REPLACE INTO {t} ({",".join(tcols)}) VALUES ({",".join(vals)});')
        n += 1
out.append('PRAGMA foreign_keys = ON;')
open(sys.argv[2], 'w').write('\n'.join(out) + '\n')
print(f'users={len(users)} rows={n} statements={len(out)}')
