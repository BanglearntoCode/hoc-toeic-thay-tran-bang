#!/usr/bin/env bash
# Chạy trọn bộ kiểm thử máy chủ và tự động hóa với dữ liệu giả.
#   bash supabase/tests/run.sh ["tên bài kiểm thử"]
set -e
cd "$(dirname "$0")/../.."
node tools/lms/sync-graders.mjs --check
node tools/lms/catalog.mjs --check >/dev/null
node tools/lms/build-apps-script.mjs --check
for suite in api automation hp10; do
  bash supabase/tests/stack.sh
  node --test ${1:+--test-name-pattern="$1"} "supabase/tests/$suite.test.mjs"
done
