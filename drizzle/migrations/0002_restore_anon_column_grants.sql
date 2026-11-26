REVOKE SELECT ON public.menu_category, public.menu_item, public.menu_item_extra, public.menu_item_option_group, public.menu_option_group, public.menu_option_value, public.promotion_campaign, public.delivery_zone FROM anon;
GRANT SELECT (id,company_id,name,sort_order,active) ON public.menu_category TO anon;
GRANT SELECT (id,company_id,category_id,name,description,price,image_url,available,featured,dietary_tags,original_price,promotion_label,is_combo,publication_status,sort_order) ON public.menu_item TO anon;
GRANT SELECT (id,menu_item_id,name,price,max_qty) ON public.menu_item_extra TO anon;
GRANT SELECT (menu_item_id,option_group_id,sort_order) ON public.menu_item_option_group TO anon;
GRANT SELECT (id,name,description,min_choices,max_choices,sort_order,active,group_kind,pricing_strategy) ON public.menu_option_group TO anon;
GRANT SELECT (id,group_id,name,price_delta,max_qty,sort_order,available) ON public.menu_option_value TO anon;
GRANT SELECT (id,company_id,name,promotion_type,menu_item_id,promotional_price,weekdays,daily_start,daily_end,starts_at,ends_at,active) ON public.promotion_campaign TO anon;
GRANT SELECT (id,company_id,name,delivery_fee,min_order,eta_minutes,active,city,region,sort_order,zone_type) ON public.delivery_zone TO anon;