import subprocess, json, re, os
def q(sql):
    out=subprocess.run(["psql","-AtX","-c",f"select coalesce(json_agg(zz),'[]') from ({sql}) zz"],capture_output=True,text=True,check=True).stdout
    return json.loads(out)
F=["20261021213000_foodcontrol_v2_core","20261021234000_foodcontrol_growth_loop","20261022143000_foodcontrol_operations_v21","20261022181500_foodcontrol_whatsapp_billing_v22","20261022213000_foodcontrol_management_v23","20261022233000_foodcontrol_sales_intelligence_v24","20261022235900_foodcontrol_menu_pro_v26","20261023120000_foodcontrol_delivery_v27","20261023183000_foodcontrol_prepilot_hardening","20261023210000_foodcontrol_inventory_sales","20261024093000_foodcontrol_order_financial_sync"]
CORE,GROW,OPS,WAB,MGMT,SI,MENU,V27,HARD,INV,FIN=range(11)
TABLE_FILE={**{t:CORE for t in "company company_user profiles user_roles app_config menu_category menu_item menu_item_extra customer order order_item rider delivery_zone coupon financial_entry whatsapp_instances whatsapp_message whatsapp_contact_state".split()},
 "order_feedback":GROW,"dining_area":OPS,"dining_table":OPS,"dining_session":OPS,"whatsapp_order_notification":WAB,
 **{t:MGMT for t in "supplier inventory_movement cash_session cash_movement".split()},
 **{t:MENU for t in "menu_option_group menu_option_value menu_item_option_group".split()},
 **{t:V27 for t in "abandoned_cart promotion_campaign customer_wallet_ledger external_order_event external_product_map external_channel_connection whatsapp_cart_session".split()},
 "public_api_rate_limit":HARD}
LATE={("order",c):OPS for c in "delivery_zone_id dining_table_id dining_session_id service_label guest_count attendant_name payment_received_at payment_received_by payment_notes".split()}
LATE.update({("company",c):WAB for c in "billing_cycle monthly_order_limit orders_unlimited billing_day overage_allowed plan_notes".split()})
LATE.update({("whatsapp_instances","status_notifications_enabled"):WAB,("whatsapp_instances","status_templates"):WAB,("whatsapp_contact_state","transactional_opt_in"):WAB})
LATE.update({("order",c):WAB for c in "whatsapp_opt_in whatsapp_opt_in_at whatsapp_last_notified_status whatsapp_last_notified_at".split()})
LATE.update({("menu_item",c):MGMT for c in "cost_price sku track_stock stock_quantity low_stock_threshold".split()}); LATE[("financial_entry","supplier_id")]=MGMT
LATE.update({("menu_item",c):MENU for c in "publication_status sort_order product_type".split()})
LATE.update({("app_config",c):V27 for c in "ai_ordering_enabled ai_ordering_model ai_ordering_prompt ai_ordering_max_turns".split()})
LATE.update({("delivery_zone",c):V27 for c in "zone_type center_latitude center_longitude radius_km".split()})
LATE.update({("order",c):V27 for c in "delivery_latitude delivery_longitude delivery_distance_km external_order_id external_payload promotion_discount cashback_earned cashback_redeemed pricing_version".split()})
LATE.update({("whatsapp_instances",c):V27 for c in "ai_ordering_enabled recovery_enabled recovery_delay_minutes recovery_message".split()})
LATE.update({("menu_option_group",c):V27 for c in "group_kind pricing_strategy".split()})
LATE[("order","inventory_reserved_at")]=INV
FUNC_FILE={**{f:CORE for f in "set_updated_at has_role is_super_admin current_company_id current_company_role handle_new_user bootstrap_super_admin restaurant_open_at create_public_order_v2 protect_last_company_admin_v1".split()},
 **{f:OPS for f in "create_public_order_v3 create_staff_order_v1 close_dining_session_v1".split()},
 **{f:MGMT for f in "adjust_inventory_v1 open_cash_session_v1 close_cash_session_v1 register_cash_movement_v1".split()},
 "sales_intelligence_v1":SI,
 **{f:MENU for f in "save_menu_option_group_v1 save_menu_item_option_assignments_v1 create_public_order_v4 create_staff_order_v2".split()},
 **{f:V27 for f in "quote_delivery_radius_v1 delivery_distance_km_v1 apply_delivery_v27_pricing_v1 create_public_order_v5 credit_order_cashback_v1 rollback_cancelled_order_customer_metrics_v1 replace_unmapped_ifood_order_items_v1 save_menu_option_group_v2".split()},
 **{f:HARD for f in "create_own_company_v1 create_public_order_v6 consume_public_rate_limit_v1".split()},
 **{f:INV for f in "attach_internal_order_customer_v1 apply_order_inventory_delta_v1 reserve_order_item_inventory_v1 restore_cancelled_order_inventory_v1".split()},
 "sync_order_financials_v1":FIN}
IDX_FILE={"financial_entry_reference_order_unique":FIN,"cash_movement_sale_reference_order_unique":FIN,"cash_session_one_open_per_company":MGMT,"idx_order_delivery_zone":OPS,"idx_order_dining_session":OPS,"idx_order_company_service":OPS,"order_external_source_unique":V27,"menu_item_company_sku_unique":MGMT,"menu_item_company_stock_alert":MGMT,"idx_menu_item_catalog_order":MENU,"idx_delivery_zone_public_order":V27}
out=[[] for _ in F]
def qi(n): return '"order"' if n=="order" else n
def norm(e):
    if e is None: return e
    e=re.sub(r"\(\((\w+) = ANY \(ARRAY\[([^\]]*)\]\)\)\)",lambda m:"("+m.group(1)+" IN ("+", ".join(x.split("::")[0] for x in m.group(2).split(", "))+"))",e)
    e=e.replace("((company_id = current_company_id()) OR is_super_admin())","(company_id = public.current_company_id() OR public.is_super_admin())")
    e=e.replace("(company_id = current_company_id())","(company_id = public.current_company_id())")
    return e
def typ(t): return {"timestamp with time zone":"timestamptz","time without time zone":"time"}.get(t,t)
# enums
en=q("select t.typname, array_agg(e.enumlabel order by e.enumsortorder) l from pg_type t join pg_enum e on e.enumtypid=t.oid join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' group by 1")
for e in en:
    out[CORE].append(f"DO $$ BEGIN CREATE TYPE public.{e['typname']} AS ENUM ("+", ".join("'"+x+"'" for x in e['l'])+"); EXCEPTION WHEN duplicate_object THEN NULL; END $$;")
cols=q("""select c.relname t,a.attname n,format_type(a.atttypid,a.atttypmod) ty,a.attnotnull nn,pg_get_expr(d.adbin,d.adrelid) df,a.attnum
from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace s on s.oid=c.relnamespace left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
where s.nspname='public' and c.relkind='r' and a.attnum>0 and not a.attisdropped order by c.relname,a.attnum""")
cons=q("""select c.relname t,k.conname n,k.contype ty,pg_get_constraintdef(k.oid) d,array_length(k.conkey,1) nk,(select attname from pg_attribute where attrelid=k.conrelid and attnum=k.conkey[1]) col
from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and k.contype in ('p','u','f','c') order by c.relname,k.contype,k.conname""")
inline={}; tcons={}
fkcols={(k['t'],k['col']) for k in cons if k['ty']=='f' and k['nk']==1}
cons=sorted(cons,key=lambda k:k['ty']!='u')
for k in cons:
    if k['ty']=='u' and k['nk']==1 and (k['t'],k['col']) in fkcols and k['t']=='order_feedback':
        inline[('U',k['t'],k['col'])]=True; continue
    d=k['d'].replace("UNIQUE (","UNIQUE(").replace("PRIMARY KEY (","PRIMARY KEY(")
    d=norm(d) if k['ty']=='c' else d
    if k['ty']=='f' and k['nk']==1:
        ref=re.search(r"REFERENCES (\S+)\((\w+)\)(.*)",d)
        tgt=ref.group(1); tgt=tgt if tgt.startswith(("auth.","public.")) else "public."+tgt
        inline[(k['t'],k['col'])]=(" UNIQUE" if inline.get(('U',k['t'],k['col'])) else "")+f" REFERENCES {tgt}({ref.group(2)})"+ref.group(3)
    else:
        # attach to column if it's a single-col check on a late column
        f=LATE.get((k['t'],k['col'])) if k['nk']==1 else None
        tcons.setdefault(k['t'],[]).append((k['n'],d,f))
tables={}
for c in cols: tables.setdefault(c['t'],[]).append(c)
def coldef(c):
    s=f"{c['n']} {typ(c['ty'])}"+inline.get((c['t'],c['n']),"")
    if c['nn']: s+=" NOT NULL"
    if c['df'] is not None: s+=f" DEFAULT {c['df']}"
    return s
grants=q("""select c.relname t, r.r, array_remove(array[case when has_table_privilege(r.r,c.oid,'SELECT') then 'SELECT' end,case when has_table_privilege(r.r,c.oid,'INSERT') then 'INSERT' end,case when has_table_privilege(r.r,c.oid,'UPDATE') then 'UPDATE' end,case when has_table_privilege(r.r,c.oid,'DELETE') then 'DELETE' end],null) p
from pg_class c join pg_namespace s on s.oid=c.relnamespace cross join (values ('anon'),('authenticated'),('service_role')) r(r) where s.nspname='public' and c.relkind='r'""")
_acl=q("""select c.relname t,a.attname c,a.attacl::text[] acl from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and a.attacl is not null order by 1,2""")
_m={}
for r in _acl:
    for e in r['acl']:
        role,rest=e.split('=',1); privs=rest.split('/')[0]
        for ch,pn in (('r','SELECT'),('w','UPDATE'),('a','INSERT')):
            if ch in privs and role in ('anon','authenticated'): _m.setdefault((r['t'],role,pn),[]).append(r['c'])
colgr=[{'t':k[0],'g':k[1],'p':k[2],'c':v} for k,v in _m.items()]
pols=q("""select polrelid::regclass::text t,polname n,polcmd c,polpermissive p,array(select case when x=0 then 'public' else x::regrole::text end from unnest(polroles) x) r,pg_get_expr(polqual,polrelid) u,pg_get_expr(polwithcheck,polrelid) w from pg_policy where polrelid::regclass::text not like '%.%' or polrelid::regclass::text like 'storage.%' order by 1,2""")
CMD={'r':'SELECT','a':'INSERT','w':'UPDATE','d':'DELETE','*':'ALL'}
idx=q("""select c.relname n,t.relname tb,pg_get_indexdef(i.indexrelid) d from pg_index i join pg_class c on c.oid=i.indexrelid join pg_class t on t.oid=i.indrelid join pg_namespace s on s.oid=t.relnamespace where s.nspname='public' and not exists(select 1 from pg_constraint where conindid=i.indexrelid)""")
trg=q("""select c.relname tb,t.tgname n,p.proname f,pg_get_triggerdef(t.oid) d from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_proc p on p.oid=t.tgfoid join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and not t.tgisinternal""")
fns=q("""select p.proname n,pg_get_functiondef(p.oid) d,oidvectortypes(p.proargtypes) a,has_function_privilege('anon',p.oid,'EXECUTE') an,has_function_privilege('authenticated',p.oid,'EXECUTE') au from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' order by p.proname""")
fileof=lambda t:TABLE_FILE[t]
for t in sorted(tables,key=lambda x:(fileof(x),list(TABLE_FILE).index(x))):
    f=fileof(t); early=[c for c in tables[t] if LATE.get((t,c['n']),f)==f]
    kw="CREATE TABLE" if t=="order_feedback" else "CREATE TABLE IF NOT EXISTS"
    body=[coldef(c) for c in early]+[f"CONSTRAINT {n} {d}" for n,d,lf in tcons.get(t,[]) if lf is None or lf==f]
    out[f].append(f"{kw} public.{qi(t)} (\n  "+",\n  ".join(body)+"\n);")
    for c in tables[t]:
        lf=LATE.get((t,c['n']),f)
        if lf!=f: out[lf].append(f"ALTER TABLE public.{qi(t)} ADD COLUMN IF NOT EXISTS {coldef(c)};")
    for n,d,lf in tcons.get(t,[]):
        if lf is not None and lf!=f: out[lf].append(f"DO $$ BEGIN ALTER TABLE public.{qi(t)} ADD CONSTRAINT {n} {d}; EXCEPTION WHEN duplicate_object THEN NULL; END $$;")
    for g in grants:
        if g['t']==t:
            out[f].append(f"REVOKE ALL PRIVILEGES ON TABLE public.{qi(t)} FROM {g['r']};")
            if g['p']: out[f].append(f"GRANT {', '.join(g['p'])} ON TABLE public.{qi(t)} TO {g['r']};")
    for g in colgr:
        if g['t']==t and not any(x['t']==t and x['r']==g['g'] and g['p'] in x['p'] for x in grants):
            out[f].append(f"GRANT {g['p']} ({', '.join(g['c'])}) ON TABLE public.{qi(t)} TO {g['g']};")
    out[f].append(f"ALTER TABLE public.{qi(t)} ENABLE ROW LEVEL SECURITY;")
    for p in pols:
        if p['t'].strip('"') in (t,) :
            s=f'DROP POLICY IF EXISTS "{p["n"]}" ON public.{qi(t)};\nCREATE POLICY "{p["n"]}" ON public.{qi(t)} AS {"PERMISSIVE" if p["p"] else "RESTRICTIVE"} FOR {CMD[p["c"]]} TO {", ".join(p["r"])}'
            if p['u']: s+=f"\n  USING {norm(p['u'])}"
            if p['w']: s+=f"\n  WITH CHECK {norm(p['w'])}"
            out[f].append(s+";")
for i in idx:
    out[IDX_FILE.get(i['n'],fileof(i['tb']))].append(i['d'].replace("CREATE INDEX","CREATE INDEX IF NOT EXISTS").replace("CREATE UNIQUE INDEX","CREATE UNIQUE INDEX IF NOT EXISTS")+";")
for fn in fns:
    f=FUNC_FILE[fn['n']]; out[f].append(fn['d'].rstrip()+";")
    sig=f"public.{fn['n']}({fn['a']})"
    out[f].append(f"REVOKE ALL ON FUNCTION {sig} FROM PUBLIC, anon;")
    if fn['au']: out[f].append(f"GRANT EXECUTE ON FUNCTION {sig} TO authenticated;")
    if fn['an']: out[f].append(f"GRANT EXECUTE ON FUNCTION {sig} TO anon;")
    out[f].append(f"GRANT EXECUTE ON FUNCTION {sig} TO service_role;")
for t in trg:
    f=fileof(t['tb']) if t['f']=="set_updated_at" else FUNC_FILE[t['f']]
    out[f].append(f"DROP TRIGGER IF EXISTS {t['n']} ON public.{qi(t['tb'])};\n{t['d']};")
for p in pols:
    if p['t'].startswith("storage."):
        s=f'DROP POLICY IF EXISTS "{p["n"]}" ON storage.objects;\nCREATE POLICY "{p["n"]}" ON storage.objects FOR {CMD[p["c"]]} TO {", ".join(p["r"])}'
        if p['u']: s+=f"\n  USING {p['u']}"
        if p['w']: s+=f"\n  WITH CHECK {p['w']}"
        out[MENU].append(s+";")
extra={CORE:['DROP POLICY IF EXISTS "anon can view order by id for active tenants" ON public."order";','DROP POLICY IF EXISTS "anon can view order items for active tenants" ON public.order_item;','DROP POLICY IF EXISTS or_insert_anon ON public."order";','REVOKE ALL PRIVILEGES ON TABLE public."order" FROM anon;','REVOKE ALL PRIVILEGES ON TABLE public.order_item FROM anon;','REVOKE ALL PRIVILEGES ON TABLE public.customer FROM anon;'],
 GROW:["REVOKE ALL PRIVILEGES ON TABLE public.order_feedback FROM anon, authenticated;"],
 HARD:["DROP POLICY IF EXISTS co_insert_auth ON public.company;","DROP POLICY IF EXISTS cu_insert ON public.company_user;","REVOKE INSERT, UPDATE, DELETE ON TABLE public.company FROM authenticated;"]}
# company UPDATE column grants belong to hardening
for g in colgr:
    if g['t']=='company' and g['g']=='authenticated' and g['p']=='UPDATE':
        line=f"GRANT UPDATE ({', '.join(g['c'])}) ON TABLE public.company TO authenticated;"
        out[CORE]=[x for x in out[CORE] if x!=line]; extra[HARD].append(line)
os.makedirs("supabase/migrations",exist_ok=True)
for i,name in enumerate(F):
    hdr=f"-- {name}\n-- Reconstructed from the live Lovable Cloud schema (pg catalog) on 2026-11-24.\n-- Idempotent: safe to re-run against the existing database.\n\n"
    open(f"supabase/migrations/{name}.sql","w").write(hdr+"\n\n".join(extra.get(i,[])[:3 if i==HARD else 99] if False else [])+"\n\n".join(([*extra.get(i,[])] if i!=HARD else extra[HARD][:2])+out[i]+(extra[HARD][2:] if i==HARD else []))+"\n")
print("ok")
