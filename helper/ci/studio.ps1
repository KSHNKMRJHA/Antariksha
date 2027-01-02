# The Studio's own window on real Windows: it starts the engine (and fetches numpy, sgp4, spiceypy once), shows the page,
# and ends the engine when it is closed.
$ErrorActionPreference = 'Stop'
$root = Resolve-Path ..
$p = Start-Process ./Antariksha.exe -ArgumentList '--window', 'own', '--dir', "`"$root`"" -PassThru
$at = 'http://127.0.0.1:8020/health'
$up = $false
foreach ($i in 1..240) {
  if ($p.HasExited) { throw "the window closed by itself: $(Get-Content "$root\user\studio.log" -Raw)" }
  try { $null = Invoke-WebRequest $at -TimeoutSec 2; $up = $true; break } catch { Start-Sleep 1 }
}
if (-not $up) { throw "the engine did not answer: $(Get-Content "$root\user\studio.log" -Raw)" }
Start-Sleep 15
$p.Refresh()
"Window title: $($p.MainWindowTitle)"
if ($p.MainWindowTitle -notlike 'Antariksha Studio*') { throw 'the window did not open' }
if (Test-Path "$root\user\own-window.trying") { throw 'the page was not loaded' }
$again = Start-Process ./Antariksha.exe -ArgumentList '--window', 'own', '--dir', "`"$root`"" -PassThru
if (-not $again.WaitForExit(8000)) { throw 'a second start did not go to the window that is open' }
$null = $p.CloseMainWindow()
if (-not $p.WaitForExit(15000)) { throw 'the program did not close with its window' }
Start-Sleep 1
try { $null = Invoke-WebRequest $at -TimeoutSec 2; $left = $true } catch { $left = $false }
if ($left) { throw 'the engine was still there after the window was closed' }
'Opened once, closed cleanly, no engine left'
