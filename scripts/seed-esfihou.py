"""Gera o SQL de cadastro do Esfihou! a partir de scripts/cardapio_esfihou.py
(cardápio online de 26/11/2026). Rodar uma vez num banco sem o Esfihou:

  python3 scripts/seed-esfihou.py > /tmp/seed.sql   (e aplicar no banco)
"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cardapio_esfihou as c

BASE = "/esfihou-campos-do-jordao/cardapio"


def q(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, float):
        return f"{v:.2f}"
    if isinstance(v, int):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


horas = {d: "18:30-23:00" for d in ("seg", "ter", "qui", "sex", "sab", "dom")}
empresa = dict(
    name="Esfihou!", slug="esfihou", status="active", telefone="12996205277", whatsapp="5512996205277",
    logo_url=BASE + "/esfihou/logo.webp", cor_primaria="#C81E16", cor_secundaria="#15100C", cor_destaque="#F6B21B",
    descricao_curta="Esfihas quentinhas e super recheadas no Capivari. Entrega em até 1h15 ou retirada em 20 min.",
    delivery_fee=0.0, min_order=0.0, orders_unlimited=True, overage_allowed=True, timezone="America/Sao_Paulo",
)
out = ["-- Cadastro do Esfihou! (gerado por scripts/seed-esfihou.py)", "DO $seed$", "DECLARE", " _c uuid; _cat uuid;", "BEGIN"]
cols = ", ".join(empresa) + ", endereco, business_hours, payment_methods, service_modes"
vals = ", ".join(q(v) if k != "status" else "'active'::company_status" for k, v in empresa.items())
end = json.dumps({"street": "Rua Doutor Vitor Godinho", "number": "215", "neighborhood": "Capivari",
                  "city": "Campos do Jordão", "state": "SP", "zip": "12460-130"}, ensure_ascii=False)
pag = json.dumps({"cash": True, "debit_card": True, "credit_card": True, "pix_at_counter": True})
modos = json.dumps({"pickup": True, "counter": True, "dine_in": False, "delivery": True})
out.append(f" INSERT INTO public.company ({cols}) VALUES ({vals}, {q(end)}::jsonb, {q(json.dumps(horas))}::jsonb, {q(pag)}::jsonb, {q(modos)}::jsonb) RETURNING id INTO _c;")

for i, (cat, itens) in enumerate(c.CATEGORIAS):
    out.append(f" INSERT INTO public.menu_category (company_id, name, sort_order) VALUES (_c, {q(cat)}, {(i + 1) * 10}) RETURNING id INTO _cat;")
    for n, (nome, desc, preco, foto, _url) in enumerate(itens):
        out.append(
            " INSERT INTO public.menu_item (company_id, category_id, name, description, price, image_url, sort_order, featured, is_combo, publication_status, available)"
            f" VALUES (_c, _cat, {q(nome)}, {q(desc)}, {q(float(preco))}, {q(f'{BASE}/esfihou/fotos/{foto}.webp')}, {n * 10},"
            f" {q(nome in c.DESTAQUES)}, {q(cat == 'Combos')}, 'published', true);")
out += ["END", "$seed$;"]
print("\n".join(out))
