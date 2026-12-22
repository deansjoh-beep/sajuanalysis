# 스마트스토어 수집 10분마다 자동 실행 등록 — setup-windows.ps1 이 연결 점검에 성공한 뒤 부른다.
# 로그인한 동안 창 없이(conhost --headless) 돈다. 기록: %USERPROFILE%\smartstore-sync\logs
param([string]$TaskName = 'yuai-smartstore-sync', [string]$SyncArgs = 'run')
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$node = (Get-Command node.exe).Source
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless `"$node`" --import tsx scripts/smartstore-sync.ts $SyncArgs" -WorkingDirectory $repo
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 20) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
  -Description '스마트스토어 주문 수집 (smartstore-sync)' -Force | Out-Null
Write-Host "등록 완료: 노트북이 켜져 있는 동안 10분마다 수집해요 ($TaskName)" -ForegroundColor Green
