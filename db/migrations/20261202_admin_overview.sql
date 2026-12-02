-- Admin dashboard data: funnel and "where is everyone" follow the game as it is today (guild intro -> starter fights -> training ground -> floors),
-- plus an `activity` list covering the whole game (fights, kills, quests, market, training houses, gear, guild decor, bosses ...).

-- One number per place a player can be. 0 no name yet, 1 named, 2 in the starter fights, 3 won them, 4 training: first monsters, 5 killed one,
-- 6 fighters at level 5, 7 potion in a shortcut slot, 8 finished training / on Floor 1, 9-11 cleared floor 1-3.
create or replace function public._admin_stage(p_tutorial integer, p_training integer, p_cleared integer, p_name text) returns integer
language sql immutable set search_path = '' as $$
  select case
    when p_tutorial >= 6 then case when p_training >= 100 then 8 + least(greatest(p_cleared, 0), 3) when p_training <= 1 then 3 when p_training = 2 then 4 when p_training = 3 then 5 when p_training = 4 then 6 else 7 end
    when p_tutorial >= 4 then 2
    when p_tutorial >= 1 or p_name !~ '^player_[0-9a-f]{8}$' then 1
    else 0 end
$$;
revoke all on function public._admin_stage(integer, integer, integer, text) from public, anon, authenticated;

create or replace function public.admin_overview(p_token text, p_days integer default 14) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_since timestamptz; r jsonb;
begin
  if not public.admin_check(p_token) then raise exception 'unauthorized'; end if;
  p_days := greatest(1, least(p_days, 90));
  v_since := date_trunc('day', now()) - ((p_days - 1) || ' days')::interval;
  select jsonb_build_object(
    'generated', now(),
    'totals', (select jsonb_build_object(
        'players', (select count(*) from public.profiles),
        'new_players', (select count(*) from public.profiles where created_at >= v_since),
        'visitors', (select count(distinct session_id) from public.analytics_events where created_at >= v_since),
        'active_users', (select count(distinct user_id) from public.analytics_events where created_at >= v_since and user_id is not null),
        'returning', (select count(*) from (select user_id from public.analytics_events where created_at >= v_since and user_id is not null group by user_id having count(distinct created_at::date) > 1) x),
        'active_now', (select count(distinct session_id) from public.analytics_events where created_at > now() - interval '5 minutes'),
        'events', (select count(*) from public.analytics_events where created_at >= v_since),
        'errors', (select count(*) from public.analytics_events where created_at >= v_since and name = 'error'),
        'avg_session_min', (select round(coalesce(avg(extract(epoch from (x.e - x.s)) / 60), 0)::numeric, 1) from (select min(created_at) as s, max(created_at) as e from public.analytics_events where created_at >= v_since group by session_id having count(*) > 1) x),
        'finished_training', (select count(*) from public.profiles where tutorial_step >= 6 and training_step >= 100),
        'coins_in_game', (select coalesce(sum(coins),0) from public.profiles))),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d::date,
        'visitors', (select count(distinct session_id) from public.analytics_events a where a.created_at >= d and a.created_at < d + interval '1 day'),
        'users', (select count(distinct user_id) from public.analytics_events a where a.created_at >= d and a.created_at < d + interval '1 day' and user_id is not null),
        'signups', (select count(*) from public.profiles p where p.created_at >= d and p.created_at < d + interval '1 day'),
        'fights', (select count(*) from public.matches m where m.created_at >= d and m.created_at < d + interval '1 day')) order by d), '[]'::jsonb)
      from generate_series(v_since, date_trunc('day', now()), interval '1 day') d),
    'funnel', (select jsonb_agg(jsonb_build_object('step', s.step, 'n', s.n) order by s.o) from (
        select 1 o, 'Created an account' step, count(*) n from public.profiles where created_at >= v_since
        union all select 2, 'Chose a name', count(*) from public.profiles where created_at >= v_since and public._admin_stage(tutorial_step, training_step, floor_cleared, username) >= 1
        union all select 3, 'Won the starter fights', count(*) from public.profiles where created_at >= v_since and public._admin_stage(tutorial_step, training_step, floor_cleared, username) >= 3
        union all select 4, 'Killed a monster in training', count(*) from public.profiles where created_at >= v_since and public._admin_stage(tutorial_step, training_step, floor_cleared, username) >= 5
        union all select 5, 'Took fighters to level 5', count(*) from public.profiles where created_at >= v_since and public._admin_stage(tutorial_step, training_step, floor_cleared, username) >= 6
        union all select 6, 'Put a potion in a shortcut slot', count(*) from public.profiles where created_at >= v_since and public._admin_stage(tutorial_step, training_step, floor_cleared, username) >= 7
        union all select 7, 'Finished training (Recruits)', count(*) from public.profiles where created_at >= v_since and public._admin_stage(tutorial_step, training_step, floor_cleared, username) >= 8
        union all select 8, 'Cleared Floor 1', count(*) from public.profiles where created_at >= v_since and floor_cleared >= 1
        union all select 9, 'Cleared Floor 2', count(*) from public.profiles where created_at >= v_since and floor_cleared >= 2
        union all select 10, 'Cleared Floor 3', count(*) from public.profiles where created_at >= v_since and floor_cleared >= 3
        union all select 11, 'Played an arena match', count(distinct mp.user_id) from public.match_participants mp join public.profiles p on p.id = mp.user_id where p.created_at >= v_since
        union all select 12, 'Came back on another day', count(*) from public.profiles p where p.created_at >= v_since and exists (select 1 from public.analytics_events a where a.user_id = p.id and a.created_at >= p.created_at + interval '20 hours')
      ) s),
    'stages', (select coalesce(jsonb_agg(jsonb_build_object('stage', t.st, 'n', t.n) order by t.st), '[]'::jsonb) from (
        select public._admin_stage(tutorial_step, training_step, floor_cleared, username) st, count(*) n from public.profiles group by 1) t),
    -- Everything players do in the game, from the game's own tables: how many times in the period, by how many different players, and how many players ever.
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('key', t.k, 'n', t.n, 'people', t.people, 'ever', t.ever) order by t.n desc, t.ever desc), '[]'::jsonb) from (
        select k, count(*) filter (where at >= v_since) as n, count(distinct uid) filter (where at >= v_since) as people, count(distinct uid) as ever from (
          select 'earn:' || reason as k, user_id as uid, created_at as at from public.coin_ledger where reason <> 'solo_match'
          union all select 'arena', mp.user_id, m.created_at from public.match_participants mp join public.matches m on m.id = mp.match_id where mp.user_id is not null
          union all select 'listing_created', seller_id, created_at from public.listings
          union all select 'listing_sold', buyer_id, closed_at from public.listings where buyer_id is not null and closed_at is not null
          union all select 'offer_made', from_user, created_at from public.offers
          union all select 'fighter_new', owner_id, created_at from public.fighters
          union all select 'gear_new', owner_id, created_at from public.gear_items
          union all select 'trinket_new', owner_id, created_at from public.trinkets
          union all select 'decor_placed', owner_id, created_at from public.guild_decor
          union all select 'training_started', f.owner_id, ts.started_at from public.training_sessions ts join public.fighters f on f.id = ts.fighter_id
          union all select 'miniboss_killed', user_id, killed_at from public.miniboss_kills
          union all select 'boss_rush', user_id, achieved_at from public.boss_rush_best
          union all select 'quest_accepted', owner_id, accepted_at from public.player_quests where accepted_at is not null
          union all select 'levelup_chosen', f.owner_id, lo.created_at from public.level_up_offers lo join public.fighters f on f.id = lo.fighter_id where lo.resolved
        ) a where uid is not null and at is not null group by k) t where t.ever > 0),
    'retention', (select coalesce(jsonb_agg(jsonb_build_object('day', t.dy, 'cohort', t.cohort, 'd1', t.d1, 'd3', t.d3, 'd7', t.d7) order by t.dy), '[]'::jsonb) from (
        select p.created_at::date as dy, count(*) as cohort,
          count(*) filter (where exists (select 1 from public.analytics_events a where a.user_id = p.id and a.created_at::date = p.created_at::date + 1)) as d1,
          count(*) filter (where exists (select 1 from public.analytics_events a where a.user_id = p.id and a.created_at::date = p.created_at::date + 3)) as d3,
          count(*) filter (where exists (select 1 from public.analytics_events a where a.user_id = p.id and a.created_at::date = p.created_at::date + 7)) as d7
        from public.profiles p where p.created_at >= v_since group by 1) t),
    'pages', (select coalesce(jsonb_agg(jsonb_build_object('path', t.path, 'views', t.views, 'people', t.people, 'avg_sec', t.avg_sec) order by t.views desc), '[]'::jsonb) from (
        select path, count(*) filter (where name = 'page_view') as views, count(distinct session_id) as people,
          round(coalesce(avg((props->>'sec')::numeric) filter (where name = 'page_leave'), 0)) as avg_sec
        from public.analytics_events where created_at >= v_since and name in ('page_view','page_leave') and path is not null group by path order by 2 desc limit 25) t),
    'exits', (select coalesce(jsonb_agg(jsonb_build_object('path', t.lp, 'n', t.n) order by t.n desc), '[]'::jsonb) from (
        select s.lp, count(*) as n from (
          select distinct on (session_id) session_id, path as lp from public.analytics_events
          where created_at >= v_since and path is not null order by session_id, created_at desc) s group by 1 order by 2 desc limit 15) t),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'n', t.n, 'people', t.people) order by t.n desc), '[]'::jsonb) from (
        select name, count(*) as n, count(distinct coalesce(user_id::text, session_id)) as people from public.analytics_events
        where created_at >= v_since and name not in ('heartbeat','page_leave','page_view','session_start','error') group by name order by 2 desc limit 40) t),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('device', t.device, 'n', t.n) order by t.n desc), '[]'::jsonb) from (
        select coalesce(props->>'device','unknown') as device, count(*) as n from public.analytics_events where name = 'session_start' and created_at >= v_since group by 1) t),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('source', t.src, 'n', t.n) order by t.n desc), '[]'::jsonb) from (
        select coalesce(nullif(props->>'ref',''),'direct') as src, count(*) as n from public.analytics_events where name = 'session_start' and created_at >= v_since group by 1 order by 2 desc limit 10) t),
    'errors', (select coalesce(jsonb_agg(jsonb_build_object('msg', t.msg, 'path', t.path, 'n', t.n, 'last', t.last_at) order by t.n desc), '[]'::jsonb) from (
        select left(props->>'msg', 140) as msg, path, count(*) as n, max(created_at) as last_at from public.analytics_events where name = 'error' and created_at >= v_since group by 1,2 order by 3 desc limit 15) t),
    'users', (select coalesce(jsonb_agg(row_to_json(u) order by u.last_seen desc nulls last, u.created_at desc), '[]'::jsonb) from (
        select p.id, p.username, p.level, p.created_at, p.coins, p.wins, p.losses, p.floor_cleared,
          public._admin_stage(p.tutorial_step, p.training_step, p.floor_cleared, p.username) as stage,
          (select max(created_at) from public.analytics_events a where a.user_id = p.id) as last_seen,
          (select count(distinct session_id) from public.analytics_events a where a.user_id = p.id) as sessions,
          (select round(sum(least(extract(epoch from (z.e - z.s)), 86400)) / 60) from (select min(created_at) as s, max(created_at) as e from public.analytics_events a where a.user_id = p.id group by session_id) z) as minutes
        from public.profiles p order by p.created_at desc limit 300) u)
  ) into r;
  return r;
end $$;
