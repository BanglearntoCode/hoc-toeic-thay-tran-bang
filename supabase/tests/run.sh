#!/usr/bin/env bash
# Chạy trọn bộ kiểm thử máy chủ với dữ liệu giả.
set -e; cd "$(dirname "$0")/../.."; node tools/lms/sync-graders.mjs --check; node tools/lms/catalog.mjs --check >/dev/null; bash supabase/tests/stack.sh; node --test ${1:+--test-name-pattern="$1"} supabase/tests/api.test.mjs
