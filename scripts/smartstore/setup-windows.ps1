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

function Get-EnvKey([string]$name) {
  if (-not (Test-Path $envFile)) { return '' }
  $m = [regex]::Matches([IO.File]::ReadAllText($envFile, $utf8), "(?m)^\s*$name\s*=\s*'?([^'\r\n]*)'?")
  if ($m.Count) { $m[$m.Count - 1].Groups[1].Value.Trim() } else { '' }
}
# 네이버 시크릿은 bcrypt salt 모양($2a$04$ + 22자). 가려진 ●●● 를 복사한 실수를 여기서 잡는다.
$secretPattern = '^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{22}$'
$idPattern = '^[A-Za-z0-9_-]{8,}$'

$hasId = (Get-EnvKey 'NAVER_COMMERCE_CLIENT_ID') -match $idPattern
$hasSecret = (Get-EnvKey 'NAVER_COMMERCE_CLIENT_SECRET') -match $secretPattern
if ($hasId -and $hasSecret -and (Read-Host '네이버 키가 이미 있어요. 다시 넣을까요? (y/N)') -eq 'y') { $hasId = $false; $hasSecret = $false }
if (-not $hasId) {
  $ip = (Invoke-RestMethod 'https://api.ipify.org' -TimeoutSec 10).Trim()
  Set-Clipboard $ip
  Write-Host ''
  Write-Host "이 컴퓨터의 IP: $ip  (복사해 뒀어요. 붙여넣기만 하세요)" -ForegroundColor Yellow
  Write-Host '열리는 커머스API센터에서 내스토어 애플리케이션을 등록하고, API 호출 IP 에 위 주소를, API 그룹에 주문 판매자를 넣으세요.'
  Start-Process 'https://apicenter.commerce.naver.com'
  Write-Host ''
  while ($true) {
    $id = Read-Hidden '애플리케이션 ID 붙여넣기 (화면에 안 보여요)'
    if ($id -match $idPattern) { break }
    Write-Host 'ID 모양이 아니에요. 다시 복사해서 붙여넣어 주세요. (그만두려면 Ctrl+C)' -ForegroundColor Red
  }
  Save-EnvKey 'NAVER_COMMERCE_CLIENT_ID' $id
}
if (-not $hasSecret) {
  while ($true) {
    $secret = Read-Hidden '애플리케이션 시크릿 붙여넣기 (화면에 안 보여요)'
    if ($secret -match $secretPattern) { break }
    Write-Host '시크릿 모양이 아니에요. 화면에서 [보기]나 [복사]를 눌러 $2a$ 로 시작하는 값을 복사해 주세요. (그만두려면 Ctrl+C)' -ForegroundColor Red
  }
  Save-EnvKey 'NAVER_COMMERCE_CLIENT_SECRET' $secret
  $secret = $null
}

Write-Host '연결 점검 중...'
& npm.cmd run -s smartstore-sync -- probe
if ($LASTEXITCODE -ne 0) {
  Write-Host '연결 실패 — 위 이유를 확인하고 이 명령을 다시 실행하세요. 자동 실행은 등록하지 않았어요.' -ForegroundColor Red
  exit 1
}

& (Join-Path $PSScriptRoot 'register-task.ps1')
