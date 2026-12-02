-- Temu's "Copy ID" gives a short item code like PG1401549, not the long
-- number in its links. Both can now be kept in temu_id, so a copied code is
-- also spotted when it's added twice. Codes are kept in capitals.
alter table public.list_items drop constraint list_items_temu_id_check;
alter table public.list_items
  add constraint list_items_temu_id_check check (temu_id ~ '^([0-9]{6,20}|[A-Z]{2}[0-9]{5,12})$');
