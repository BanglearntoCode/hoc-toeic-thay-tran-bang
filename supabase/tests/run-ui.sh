#!/usr/bin/env bash
# Kiểm thử giao diện trên Chromium, có đăng nhập, với dữ liệu giả. Cần Playwright (đặt NODE_PATH nếu cài toàn cục).
set -e
cd "$(dirname "$0")/../.."
log=$(mktemp)
node supabase/tests/web.mjs > "$log" 2>&1 &
site=$!
trap 'kill $site 2>/dev/null' EXIT
for _ in $(seq 60); do grep -q "Sẵn sàng" "$log" && break; kill -0 $site || { cat "$log"; exit 1; }; sleep 1; done
node --test ${1:+--test-name-pattern="$1"} supabase/tests/ui.test.mjs
node --test ${1:+--test-name-pattern="$1"} supabase/tests/auth-ui.test.mjs
node --test ${1:+--test-name-pattern="$1"} supabase/tests/hoc-sinh-ui.test.mjs
