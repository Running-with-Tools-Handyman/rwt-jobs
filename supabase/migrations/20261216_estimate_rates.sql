-- Price book additions so the office can fill an estimate from the scope lines (PR: scope and price steps).
-- Safe to run more than once. Adds columns only; nothing is removed or changed.
alter table public.settings add column if not exists shop_address text;
alter table public.settings add column if not exists shop_lat double precision;
alter table public.settings add column if not exists shop_lng double precision;
alter table public.settings add column if not exists drive_cost_per_mile numeric(8,2) default 0.70;
alter table public.settings add column if not exists bill_drive_time boolean not null default false;
alter table public.settings add column if not exists labor_cost_hourly numeric(10,2);
