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
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen(0, 0, 0, 0, $bmp.Size)
$bmp.Save("$out\window.png")
$tools = Get-ChildItem "$env:LOCALAPPDATA\AntarikshaHelper" -Filter '7za-*.exe'
if (-not $tools) { throw '7-Zip was not prepared' }
$null = $p.CloseMainWindow()
if (-not $p.WaitForExit(8000)) { throw 'the program did not close with its window' }
"Closed cleanly with code $($p.ExitCode)"
