# Runs the built program on real Windows: the command line against the
# published release, and the window itself (with a screenshot).
$ErrorActionPreference = 'Stop'
$exe = Resolve-Path ./AntarikshaHelper.exe
$out = Join-Path $PWD 'ci'

function Helper([string[]]$a, [string]$log) {
  $p = Start-Process $exe -ArgumentList $a -RedirectStandardOutput $log -PassThru -Wait
  $p.ExitCode
}

# 1. The command line sees the release and sizes up an empty folder.
$dir = Join-Path $env:RUNNER_TEMP 'My Apps\Antariksha'
$code = Helper @('--check', '--dir', "`"$dir`"", '--apod') "$out\check.log"
$check = Get-Content "$out\check.log" -Raw | ConvertFrom-Json
if ($code -ne 1 -or $check.folder.parts -lt 20 -or $check.folder.state -ne 'new') { throw "check failed ($code): $(Get-Content "$out\check.log" -Raw)" }
"Release $($check.latest): $($check.folder.parts) parts, $([math]::Round($check.folder.download / 1e9, 1)) GB"

# 2. The window opens, stays up and shows the page.
$p = Start-Process $exe -PassThru
Start-Sleep 12
if ($p.HasExited) { throw "the window closed by itself with code $($p.ExitCode)" }
$p.Refresh()
"Window title: $($p.MainWindowTitle)"
if ($p.MainWindowTitle -ne 'Antariksha Helper') { throw 'the window did not open' }
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type 'using System; using System.Runtime.InteropServices; public class Win { public struct RECT { public int L, T, R, B; } [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r); }'
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen(0, 0, 0, 0, $bmp.Size)
$bmp.Save("$out\window.png")
# A blank or failed page has a handful of colours; the real one is dark glass over the night sky.
$seen = @{}; $dark = 0; $n = 0
$r = New-Object Win+RECT
$null = [Win]::GetWindowRect($p.MainWindowHandle, [ref]$r)
for ($x = $r.L + 30; $x -lt $r.R - 30; $x += 5) { for ($y = $r.T + 60; $y -lt $r.B - 30; $y += 5) {
  if ($x -ge $b.Width -or $y -ge $b.Height -or $x -lt 0 -or $y -lt 0) { continue }
  $c = $bmp.GetPixel($x, $y); $seen[$c.ToArgb()] = 1; $n++
  if ($c.GetBrightness() -lt 0.2) { $dark++ }
} }
"Window $($r.R - $r.L)x$($r.B - $r.T) on a $($b.Width)x$($b.Height) screen, $($seen.Count) colours, $([math]::Round(100 * $dark / $n))% dark"
if ($seen.Count -lt 40 -or $dark / $n -lt 0.6) { throw 'the page did not render' }
$tools = Get-ChildItem "$env:LOCALAPPDATA\AntarikshaHelper" -Filter '7za-*.exe'
if (-not $tools) { throw '7-Zip was not prepared' }
$null = $p.CloseMainWindow()
if (-not $p.WaitForExit(8000)) { throw 'the program did not close with its window' }
"Closed cleanly with code $($p.ExitCode)"

# 3. The Studio's updater drives the program: a folder with only the code lacks everything else.
$studio = Join-Path $env:RUNNER_TEMP 'My Apps\Studio code'
New-Item -ItemType Directory $studio | Out-Null
Copy-Item ../web, ../tools, ../engine -Destination $studio -Recurse
Copy-Item ../studio_server.py, ../MANIFEST.json -Destination $studio
$env:ANTARIKSHA_HELPER = $exe
$plan = python "$studio\tools\update.py" check studio --json | Out-String | ConvertFrom-Json
"Studio updater: $($plan.studio.summary)"
if ($plan.studio.status -ne 'update' -or $plan.studio.count -lt 5000 -or $plan.studio.download -lt 15e9) { throw 'the updater did not see the missing files' }
$left = python -c "import os; print(os.getpid())"
$lock = python -c "import sys; sys.path.insert(0, r'$studio\tools'); import os, update; print(update._running(os.getpid()), update._running($left))"
if ($lock -ne 'True False') { throw "lock owner check: $lock" }
'ok Studio updater'

# 4. The same updater installs an update, repairs a file and rolls back, against a stand-in for GitHub.
python ci/updater_test.py $exe
if ($LASTEXITCODE -ne 0) { throw 'the updater test failed' }
