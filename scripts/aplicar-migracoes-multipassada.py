"""Aplica todas as migrações em várias passadas, tolerando ordem errada.
Uso: python multipassada.py <pasta_migrations> <db_url>
Cada comando roda em autocommit; o que falha volta para a próxima passada.
"""
import sys, glob, os, re, json
import psycopg

pasta, url = sys.argv[1], sys.argv[2]


def separa(sql):
    """Divide em comandos respeitando aspas simples/duplas, $tag$ e comentários."""
    out, buf, i, n = [], [], 0, len(sql)
    while i < n:
        c = sql[i]
        if c == "-" and sql.startswith("--", i):
            j = sql.find("\n", i)
            j = n if j < 0 else j
            i = j
            continue
        if c == "/" and sql.startswith("/*", i):
            j = sql.find("*/", i + 2)
            i = n if j < 0 else j + 2
            continue
        if c in ("'", '"'):
            j = i + 1
            while j < n:
                if sql[j] == c:
                    if j + 1 < n and sql[j + 1] == c:
                        j += 2
                        continue
                    break
                j += 1
            buf.append(sql[i : j + 1])
            i = j + 1
            continue
        if c == "$":
            m = re.match(r"\$[A-Za-z_]*\$", sql[i:])
            if m:
                tag = m.group(0)
                j = sql.find(tag, i + len(tag))
                j = n if j < 0 else j + len(tag)
                buf.append(sql[i:j])
                i = j
                continue
        if c == ";":
            s = "".join(buf).strip()
            if s:
                out.append(s)
            buf = []
            i += 1
            continue
        buf.append(c)
        i += 1
    s = "".join(buf).strip()
    if s:
        out.append(s)
    return out


def corrige(s):
    # parênteses que a reconstrução perdeu: USING is_super_admin() -> USING (is_super_admin())
    s = re.sub(r"\b(USING|WITH CHECK) ((?:public\.)?is_super_admin\(\))", r"\1 (\2)", s)
    # NOT VALID não existe em REFERENCES dentro da definição da coluna
    return re.sub(r"(REFERENCES [\w.\"]+\(\w+\)[^,\n]*?) NOT VALID,", r"\1,", s)


adiados = []


def tira_checks(s, f, k):
    m = re.match(r'CREATE TABLE IF NOT EXISTS ([\w."]+) \(', s)
    if not m:
        return s
    tabela, linhas, ficam = m.group(1), s.split("\n"), []
    for ln in linhas:
        t = ln.strip()
        c = re.match(r"CONSTRAINT (\w+) CHECK (.*?),?$", t)
        if c:
            corpo = c.group(2).rstrip(",")
            adiados.append((f, 9000 + k, f"DO $x$ BEGIN ALTER TABLE {tabela} ADD CONSTRAINT {c.group(1)} CHECK {corpo}; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $x$"))
            continue
        ficam.append(ln)
    return "\n".join(ficam)


cmds = []
for f in sorted(glob.glob(os.path.join(pasta, "*.sql"))):
    for k, s in enumerate(separa(open(f, encoding="utf-8").read())):
        cmds.append((os.path.basename(f), k, tira_checks(corrige(s), os.path.basename(f), k)))
cmds += adiados
print("checks adiados:", len(adiados))
print("comandos:", len(cmds))

pend = cmds
with psycopg.connect(url, autocommit=True) as con:
    passada = 0
    while pend:
        passada += 1
        falhas = []
        for f, k, s in pend:
            try:
                con.execute(s)
            except Exception as e:
                falhas.append((f, k, s, str(e).splitlines()[0]))
        print(f"passada {passada}: {len(pend) - len(falhas)} ok, {len(falhas)} falharam")
        if len(falhas) == len(pend):
            break
        pend = [(f, k, s) for f, k, s, _ in falhas]

resto = [{"arquivo": f, "n": k, "erro": e, "sql": s[:300]} for f, k, s, e in falhas] if pend else []
json.dump(resto, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "falhas.json"), "w"), ensure_ascii=False, indent=1)
print("restaram:", len(resto))
for r in resto[:40]:
    print("-", r["arquivo"][:30], r["n"], "|", r["erro"][:150])
