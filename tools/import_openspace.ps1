param(
  [Parameter()]
  [string] $SourcePath = 'D:\Project\OpenSpace-0.22.1'
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Source = (Resolve-Path -LiteralPath $SourcePath).Path
$Destination = Join-Path $ProjectRoot 'data\openspace-0.22.1'

if ($Source -eq $ProjectRoot -or $Source.StartsWith($ProjectRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'The OpenSpace source must be outside the Antariksha project folder.'
}
if (-not (Test-Path -LiteralPath (Join-Path $Source 'data') -PathType Container)) {
  throw "OpenSpace data folder not found at '$Source\data'."
}

New-Item -ItemType Directory -Force -Path $Destination | Out-Null

function Copy-TreeReadOnlySource([string] $From, [string] $To) {
  if (-not (Test-Path -LiteralPath $From -PathType Container)) { return }
  New-Item -ItemType Directory -Force -Path $To | Out-Null
  & robocopy $From $To /E /COPY:DAT /DCOPY:DAT /R:1 /W:1 /XJ /NFL /NDL /NJH /NJS
  if ($LASTEXITCODE -ge 8) { throw "Copy failed with robocopy exit code $LASTEXITCODE for '$From'." }
}

# Copy only from OpenSpace into this project; never mirror or delete from the source.
Copy-TreeReadOnlySource (Join-Path $Source 'data') (Join-Path $Destination 'openspace-data')
Copy-TreeReadOnlySource (Join-Path $Source 'data\assets') (Join-Path $Destination 'assets')
foreach ($Folder in @('profiles', 'sync', 'cache', 'temp')) {
  Copy-TreeReadOnlySource (Join-Path $Source $Folder) (Join-Path $Destination $Folder)
}

$Attribution = Join-Path $Destination 'attribution'
New-Item -ItemType Directory -Force -Path $Attribution | Out-Null
foreach ($File in @('LICENSE.md', 'CREDITS.md', 'ACKNOWLEDGMENTS.md', 'CITATION.cff')) {
  $Path = Join-Path $Source $File
  if (Test-Path -LiteralPath $Path -PathType Leaf) { Copy-Item -LiteralPath $Path -Destination $Attribution -Force }
}

$LeapSeconds = Join-Path $ProjectRoot 'data\kernels\naif0012.tls'
if (Test-Path -LiteralPath $LeapSeconds -PathType Leaf) {
  $KernelFolder = Join-Path $Destination 'sync\http\general_lsk\1'
  New-Item -ItemType Directory -Force -Path $KernelFolder | Out-Null
  Copy-Item -LiteralPath $LeapSeconds -Destination (Join-Path $KernelFolder 'naif0012.tls') -Force
}

Write-Host "OpenSpace data copied into: $Destination"
Write-Host 'The source directory was read only; existing destination files were not deleted.'
