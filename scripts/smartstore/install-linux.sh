#!/bin/bash
# 스마트스토어 수집 서버 설치 (Oracle Cloud 무료 VM · Ubuntu 기준) — 10분마다 smartstore-sync 실행.
#
#   git clone https://github.com/deansjoh-beep/sajuanalysis.git && cd sajuanalysis
#   bash scripts/smartstore/install-linux.sh
#
# 하는 일 (여러 번 실행해도 안전):
#   1) 메모리 1GB 서버용 스왑 2GB (없을 때만)
#   2) Node 24 설치 (없을 때만, NodeSource)
#   3) npm ci
#   4) .env.local 에 빠진 키를 하나씩 묻는다 — 입력은 화면에 보이지 않고, 파일은 본인만 읽을 수 있게(600)
#   5) cron 등록: 10분마다 `npm run smartstore-sync -- run`
# 실행 기록: ~/smartstore-sync/logs/YYYY-MM-DD.log (+ cron 출력 ~/smartstore-sync/logs/cron.log)
# 지우기: crontab -l | grep -v smartstore-sync | crontab -
set -euo pipefail

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$REPO"
mkdir -p "$HOME/smartstore-sync/logs"

if ! swapon --show | grep -q . && [ ! -f /swapfile ]; then
  echo "[1/5] 스왑 2GB 만들기"
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile >/dev/null && sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
else
  echo "[1/5] 스왑 있음"
fi

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" != "24" ]; then
  echo "[2/5] Node 24 설치"
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt-get install -y nodejs
else
  echo "[2/5] Node $(node -v) 있음"
fi

echo "[3/5] npm ci"
npm ci --no-audit --no-fund

echo "[4/5] .env.local 키 확인"
ENV_FILE="$REPO/.env.local"
touch "$ENV_FILE" && chmod 600 "$ENV_FILE"
ask() { # 이름, 설명, 숨김여부
  if grep -qE "^$1=.+" "$ENV_FILE"; then echo "  $1 있음"; return; fi
  local v
  if [ "$3" = "hidden" ]; then read -r -s -p "  $1 ($2): " v; echo; else read -r -p "  $1 ($2): " v; fi
  [ -n "$v" ] && printf '%s=%s\n' "$1" "$v" >> "$ENV_FILE"
}
ask NAVER_COMMERCE_CLIENT_ID "커머스API센터 애플리케이션 ID" hidden
ask NAVER_COMMERCE_CLIENT_SECRET "애플리케이션 시크릿" hidden
ask GOOGLE_SA_JSON "주문 대장 서비스 계정 키(base64 한 줄)" hidden
ask DIARY_SHEET_ID "주문 대장 시트 ID" plain
ask ADMIN_ACCESS_TOKEN "사이트 관리자 토큰" hidden
ask APP_URL "사이트 주소, 예: https://sajuanalysis.vercel.app" plain
ask SS_PRODUCT_ID_DIARY "다이어리 상품 번호" plain
ask SS_PRODUCT_ID_CAL "캘린더 상품 번호" plain

echo "[5/5] cron 등록 (10분마다)"
NPM="$(command -v npm)"
NODE_DIR="$(dirname "$(command -v node)")"
LINE="*/10 * * * * cd $REPO && PATH=$NODE_DIR:/usr/bin:/bin $NPM run -s smartstore-sync -- run >> $HOME/smartstore-sync/logs/cron.log 2>&1"
( crontab -l 2>/dev/null | grep -v 'smartstore-sync' || true; echo "$LINE" ) | crontab -
crontab -l | grep smartstore-sync

echo
echo "설치 끝. 먼저 연결 점검:  npm run smartstore-sync -- probe"
echo "그다음 할 일 미리보기:    npm run smartstore-sync -- run --dry"
