#!/bin/bash
# 議員情報の更新をまとめて実行する。
#   ./scripts/update.sh            取り直して、更新のプルリクエストを作る(1時間ほど)
#   ./scripts/update.sh test       手元の原本で作り直すだけ(取り直しと push はしない)
#   ./scripts/update.sh resume 段階  失敗した段階から取り直す(例: resume links)。プルリクエストは作らない
#   ./scripts/update.sh status     進み具合を見る
set -euo pipefail
cd "$(dirname "$0")/.."
LOG=data/auto-update.log

# 二重に実行すると同じデータを書き換えるので止める。
running() {
  [ -f data/member.db.lock ] && kill -0 "$(cat data/member.db.lock)" 2>/dev/null
}
start() {
  if running; then echo "別の更新が実行中です。./scripts/update.sh status で確認してください" >&2; exit 1; fi
  mkdir -p data
  echo "記録: $LOG"
}
# 実行中は Mac がスリープしないようにする。
run() { caffeinate -i node "$@" 2>&1 | tee -a "$LOG"; }

case "${1:-}" in
  "")     start; run scripts/auto-update.ts ;;
  test)   start; run scripts/auto-update.ts --dry-run ;;
  resume)
    [ -n "${2:-}" ] || { echo "使い方: ./scripts/update.sh resume 段階" >&2; exit 1; }
    start
    run scripts/update.ts "--refetch-from=$2"
    run scripts/export-public.ts
    echo "終わりました。docs/ と public-data/ の差分を確認して、コミットしてください" ;;
  status)
    if running; then echo "実行中です"; else echo "実行していません"; fi
    latest=$(ls -t data/*.log 2>/dev/null | head -1)
    [ -n "$latest" ] && { echo "記録: $latest"; grep -E '^=== |待ってやり直し|失敗|Error|更新が終わり' "$latest" | grep -v '✔' | tail -8; } ;;
  *) sed -n '2,6p' "$0"; exit 1 ;;
esac
