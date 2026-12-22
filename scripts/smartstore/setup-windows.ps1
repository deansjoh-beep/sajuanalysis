# 스마트스토어 주문 연동 설정 (Windows 노트북) — 한 번만 실행하면 끝.
#
#   powershell -ExecutionPolicy Bypass -File scripts\smartstore\setup-windows.ps1
#   (지우기: Unregister-ScheduledTask -TaskName "yuai-smartstore-sync" -Confirm:$false)
#
# 1) 이 컴퓨터의 인터넷 IP 를 복사하고 커머스API센터를 연다
# 2) 애플리케이션 ID·시크릿을 숨김 입력으로 받아 .env.local 에 저장
# 3) 연결 점검(probe) — 주문은 건드리지 않는다
# 4) 성공하면 10분마다 자동 실행 등록(창 없이). 밤 배치도 앞뒤로 한 번씩 수집한다.
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $repo
$envFile = Join-Path $repo '.env.local'
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Read-Hidden([string]$label) {
  $sec = Read-Host $label -AsSecureString
  (New-Object System.Net.NetworkCredential('', $sec)).Password.Trim()
}
function Save-EnvKey([string]$name, [string]$value) {
  $text = [IO.File]::ReadAllText($envFile, $utf8)
  $lines = @($text -split "`r?`n" | Where-Object { $_ -notmatch "^\s*$name\s*=" })
  while ($lines.Count -and -not $lines[-1]) { $lines = @($lines | Select-Object -SkipLast 1) }
  [IO.File]::WriteAllText($envFile, (($lines + "$name='$value'") -join "`n") + "`n", $utf8)
}

$has = (Test-Path $envFile) -and ((Get-Content $envFile -Encoding UTF8) -match '^NAVER_COMMERCE_CLIENT_SECRET=.+')
if (-not $has -or (Read-Host '네이버 키가 이미 있어요. 다시 넣을까요? (y/N)') -eq 'y') {
  $ip = (Invoke-RestMethod 'https://api.ipify.org' -TimeoutSec 10).Trim()
  Set-Clipboard $ip
  Write-Host ''
  Write-Host "이 컴퓨터의 IP: $ip  (복사해 뒀어요. 붙여넣기만 하세요)" -ForegroundColor Yellow
  Write-Host '열리는 커머스API센터에서 내스토어 애플리케이션을 등록하고, API 호출 IP 에 위 주소를, API 그룹에 주문 판매자를 넣으세요.'
  Start-Process 'https://apicenter.commerce.naver.com'
  Write-Host ''
  $id = Read-Hidden '애플리케이션 ID 붙여넣기 (화면에 안 보여요)'
  $secret = Read-Hidden '애플리케이션 시크릿 붙여넣기 (화면에 안 보여요)'
  if (-not $id -or -not $secret) { throw 'ID 와 시크릿이 모두 필요해요.' }
  if ("$id$secret" -match "['\s]") { throw '값에 따옴표나 공백이 섞였어요. 다시 복사해 주세요.' }
  Save-EnvKey 'NAVER_COMMERCE_CLIENT_ID' $id
  Save-EnvKey 'NAVER_COMMERCE_CLIENT_SECRET' $secret
  $id = $null; $secret = $null
}

Write-Host '연결 점검 중...'
& npm.cmd run -s smartstore-sync -- probe
if ($LASTEXITCODE -ne 0) {
  Write-Host '연결 실패 — 위 이유를 확인하고 이 명령을 다시 실행하세요. 자동 실행은 등록하지 않았어요.' -ForegroundColor Red
  exit 1
}

& (Join-Path $PSScriptRoot 'register-task.ps1')
