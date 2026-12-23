#!/usr/bin/env bash
# Dựng Postgres + Supabase Auth + PostgREST cục bộ để kiểm thử với dữ liệu giả. Không đụng project thật.
# Cần: LMS_STACK trỏ tới thư mục có auth/ (Supabase Auth), pgrst/postgrest. Mặc định /opt/lms.
set -euo pipefail
S=${LMS_STACK:-/opt/lms}; D=${LMS_DB_DIR:-/tmp/lms-pg}; HERE=$(cd "$(dirname "$0")/.." && pwd); PG=/usr/lib/postgresql/16/bin; P=55432
[ -f "$D/pids" ] && xargs -r kill < "$D/pids" 2>/dev/null || true
[ -d "$D/data" ] && runuser -u postgres -- $PG/pg_ctl -D "$D/data" -m immediate stop >/dev/null 2>&1 || true
for i in $(seq 40); do curl -s --noproxy "*" 127.0.0.1:9999/health >/dev/null || break; sleep .25; done
rm -rf "$D"; mkdir -p "$D"; chown postgres "$D"
runuser -u postgres -- $PG/initdb -D "$D/data" -A trust >/dev/null
runuser -u postgres -- $PG/pg_ctl -D "$D/data" -o "-p $P -k $D -c fsync=off" -l "$D/log" -w start >/dev/null
Q="psql -qX -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $P -U postgres"
$Q <<'SQL'
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;
create role supabase_auth_admin login superuser; alter role supabase_auth_admin set search_path = auth; create schema auth authorization supabase_auth_admin; create schema extensions; grant usage on schema extensions, public to anon, authenticated, service_role; grant usage on schema auth to anon, authenticated, service_role;
create schema storage; create table storage.buckets (id text primary key, name text, public boolean); create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text); alter table storage.objects enable row level security; grant usage on schema storage to authenticated; grant select on storage.objects to authenticated;
SQL
export JWT="lms-local-test-secret-at-least-32-characters"
( cd "$S/auth"; export DATABASE_URL="postgres://supabase_auth_admin@127.0.0.1:$P/postgres" GOTRUE_DB_DRIVER=postgres GOTRUE_JWT_SECRET=$JWT GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_ADMIN_ROLES=service_role GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_EXP=3600 GOTRUE_SITE_URL=http://127.0.0.1:8099 GOTRUE_URI_ALLOW_LIST='http://127.0.0.1:8099/**' API_EXTERNAL_URL=http://127.0.0.1:54321/auth/v1 GOTRUE_API_HOST=127.0.0.1 PORT=9999 GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_MFA_TOTP_ENROLL_ENABLED=true GOTRUE_MFA_TOTP_VERIFY_ENABLED=true GOTRUE_RATE_LIMIT_TOKEN_REFRESH=100000; exec ./auth ) > "$D/auth.log" 2>&1 & echo $! >> "$D/pids"
for i in $(seq 60); do curl -s --noproxy '*' 127.0.0.1:9999/health >/dev/null && break; sleep .5; done
for f in "$HERE"/migrations/*.sql; do $Q -1 -f "$f"; done
PGRST_DB_URI="postgres://authenticator@127.0.0.1:$P/postgres" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET=$JWT PGRST_SERVER_PORT=3999 PGRST_SERVER_HOST=127.0.0.1 PGRST_DB_MAX_ROWS=1000 nohup "$S/pgrst/postgrest" > "$D/pgrst.log" 2>&1 & echo $! >> "$D/pids"
for i in $(seq 60); do curl -s --noproxy '*' 127.0.0.1:3999/ >/dev/null && break; sleep .5; done
echo "Sẵn sàng: Postgres $P, Auth 9999, PostgREST 3999"
