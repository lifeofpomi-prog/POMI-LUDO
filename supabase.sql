-- Run once in Supabase -> SQL Editor. Stores the game data so it survives Render restarts.
create table if not exists pomi_state (id int primary key, data jsonb not null, updated_at timestamptz default now());
alter table pomi_state enable row level security;  -- no policies: only the server's service_role key can read/write
