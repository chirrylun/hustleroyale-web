-- Bow, Rifle and Lute join the armourer's weapons (rank 1-4 art is in), each for the classes that fit it.
insert into public.equipment_bases (slug, name, slot, kind, classes, atk, def, magic, hp, spd, base_price, sort, max_rank) values
  ('bow',   'Bow',   'weapon', 'bow',   array['ranger','archer','marksman'],      3, 0, 0, 0, 1, 160, 7, 4),
  ('rifle', 'Rifle', 'weapon', 'rifle', array['marksman','sharpshooter'],         4, 0, 0, 0, 0, 190, 8, 4),
  ('lute',  'Lute',  'weapon', 'lute',  array['bard'],                            1, 0, 3, 0, 1, 160, 9, 4)
on conflict (slug) do update set name = excluded.name, slot = excluded.slot, kind = excluded.kind, classes = excluded.classes,
  atk = excluded.atk, def = excluded.def, magic = excluded.magic, hp = excluded.hp, spd = excluded.spd, base_price = excluded.base_price, sort = excluded.sort, max_rank = excluded.max_rank;
