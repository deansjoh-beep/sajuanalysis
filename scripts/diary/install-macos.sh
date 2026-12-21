#!/bin/sh
# diary-batch 매일 21:00 자동 실행 등록 (macOS launchd)
#
#   sh scripts/diary/install-macos.sh
#   (지우기: launchctl bootout gui/$(id -u)/kr.yuai.diary-batch && rm ~/Library/LaunchAgents/kr.yuai.diary-batch.plist)
#
# launchd 의 StartCalendarInterval 은 잠자기 중에 놓친 실행을 깨어난 뒤 한 번 실행한다.
# 실행 기록: ~/diary-batch/logs/YYYY-MM-DD.log (+ launchd 표준출력은 ~/diary-batch/logs/launchd.log)
set -eu

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
NPM="$(command -v npm)"
NODE_DIR="$(dirname "$(command -v node)")"
PLIST="$HOME/Library/LaunchAgents/kr.yuai.diary-batch.plist"
mkdir -p "$HOME/diary-batch/logs" "$HOME/Library/LaunchAgents"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>kr.yuai.diary-batch</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NPM</string><string>run</string><string>diary-batch</string><string>--</string><string>run</string>
  </array>
  <key>WorkingDirectory</key><string>$REPO</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$NODE_DIR:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>21</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>$HOME/diary-batch/logs/launchd.log</string>
  <key>StandardErrorPath</key><string>$HOME/diary-batch/logs/launchd.log</string>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)/kr.yuai.diary-batch" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "등록 완료: 매일 21:00 — $REPO 에서 npm run diary-batch -- run"
echo "지금 한 번 돌려 보기: launchctl kickstart gui/$(id -u)/kr.yuai.diary-batch"
