# CI only. Launch the release executable against a fresh, isolated profile.
$ErrorActionPreference = 'Stop'
$env:TOKMAN_HOME_OVERRIDE = Join-Path $env:RUNNER_TEMP 'TokGod Test 用户'
$env:TOKMAN_DIR = Join-Path $env:TOKMAN_HOME_OVERRIDE '.tokman'
$env:CODEX_HOME = Join-Path $env:TOKMAN_HOME_OVERRIDE '.codex'
New-Item -ItemType Directory -Force -Path $env:TOKMAN_DIR | Out-Null
Set-Content -Encoding ascii -Path (Join-Path $env:TOKMAN_DIR 'config.json') -Value '{"cursor":{"enabled":false}}'
$release = Resolve-Path 'desktop/src-tauri/target/release'
$app = Start-Process -FilePath (Join-Path $release 'tokgod-desktop.exe') -PassThru
try {
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    $app.Refresh()
    if ($app.HasExited) { throw "Desktop process exited: $($app.ExitCode)" }
    if ((Test-Path (Join-Path $env:TOKMAN_DIR 'tokman.db')) -and $app.MainWindowHandle -ne 0) {
      $live = & (Join-Path $release 'tokgod-engine.exe') live | ConvertFrom-Json
      if ($live.lastScanAt) { Write-Host "Windows desktop started, window present, scan complete"; return }
    }
  }
  throw 'No Windows app window / first scan did not complete'
} finally {
  if (!$app.HasExited) { Stop-Process -Id $app.Id }
}
