# Installs the COMIX NSIS installer silently, checks what it installed, runs the packaged-app
# test against the installed copy, uninstalls, and checks that everything was removed.
# Intended for a clean Windows machine (the GitHub Actions runner).
#
# Usage: pwsh tests/installer-test.ps1 -Installer release\COMIX-Setup-1.0.1.exe -Version 1.0.1
param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [Parameter(Mandatory = $true)][string]$Version
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$installDir = Join-Path $env:LOCALAPPDATA 'Programs\COMIX'
$startMenuLink = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\COMIX.lnk'
$desktopLink = Join-Path ([Environment]::GetFolderPath('Desktop')) 'COMIX.lnk'
$uninstallRoot = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'

function Get-ComixUninstallEntry {
  Get-ChildItem $uninstallRoot -ErrorAction SilentlyContinue |
    ForEach-Object { Get-ItemProperty $_.PSPath } |
    Where-Object { $_.DisplayName -like 'COMIX*' }
}

function Assert-True([bool]$condition, [string]$message) {
  if (-not $condition) { throw "FAILED: $message" }
  Write-Host "  ok  $message"
}

if (Test-Path $installDir) { throw "COMIX is already installed at $installDir; this test needs a clean machine." }

Write-Host "Installing $Installer silently..."
$p = Start-Process -FilePath (Resolve-Path $Installer) -ArgumentList '/S' -PassThru -Wait
Assert-True ($p.ExitCode -eq 0) "installer exited with code 0 (got $($p.ExitCode))"

$exe = Join-Path $installDir 'COMIX.exe'
Assert-True (Test-Path $exe) 'COMIX.exe installed'
foreach ($f in 'LICENSE.txt', 'THIRD_PARTY_NOTICES.md', 'LICENSES.chromium.html', 'Uninstall COMIX.exe',
  'resources\app.asar', 'resources\app.asar.unpacked\node_modules\7z-wasm\7zz.wasm',
  'resources\app.asar.unpacked\node_modules\node-unrar-js\dist\js\unrar.wasm') {
  Assert-True (Test-Path (Join-Path $installDir $f)) "$f installed"
}
$info = (Get-Item $exe).VersionInfo
Assert-True ($info.ProductName -eq 'COMIX') "product name is COMIX (got '$($info.ProductName)')"
Assert-True ($info.ProductVersion -like "$Version*") "product version is $Version (got '$($info.ProductVersion)')"
Assert-True ($info.LegalCopyright -like '*itzPardhiv*') "copyright set (got '$($info.LegalCopyright)')"
$sig = Get-AuthenticodeSignature $exe
Write-Host "  info Authenticode status: $($sig.Status) (COMIX releases are not code-signed)"

Assert-True (Test-Path $startMenuLink) 'Start menu shortcut created'
Assert-True (Test-Path $desktopLink) 'desktop shortcut created'
$entry = Get-ComixUninstallEntry
Assert-True ($null -ne $entry) 'Apps & features entry registered'
Assert-True ($entry.DisplayVersion -eq $Version) "Apps & features shows version $Version"
foreach ($ext in '.cbr', '.cbz', '.cb7', '.cbt') {
  Assert-True (Test-Path "HKCU:\Software\Classes\$ext") "$ext file association registered"
}

Write-Host 'Running the packaged-app test against the installed copy...'
node (Join-Path $root 'tests\e2e-packaged.mjs') $exe
if ($LASTEXITCODE -ne 0) { throw 'FAILED: packaged-app test against the installed copy' }

Write-Host 'Uninstalling silently...'
$uninstaller = Join-Path $installDir 'Uninstall COMIX.exe'
Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait
# The NSIS uninstaller re-launches itself from %TEMP%, so wait for the files to disappear.
$deadline = (Get-Date).AddMinutes(2)
while (((Test-Path $exe) -or (Get-Process -Name 'Un_A', 'Au_' -ErrorAction SilentlyContinue)) -and (Get-Date) -lt $deadline) {
  Start-Sleep -Milliseconds 500
}

Assert-True (-not (Test-Path $exe)) 'COMIX.exe removed'
Assert-True (-not (Test-Path $startMenuLink)) 'Start menu shortcut removed'
Assert-True (-not (Test-Path $desktopLink)) 'desktop shortcut removed'
Assert-True ($null -eq (Get-ComixUninstallEntry)) 'Apps & features entry removed'
$progIds = @{ '.cbr' = 'COMIX Comic Book RAR'; '.cbz' = 'COMIX Comic Book ZIP'; '.cb7' = 'COMIX Comic Book 7z'; '.cbt' = 'COMIX Comic Book TAR' }
foreach ($ext in $progIds.Keys) {
  $progId = $progIds[$ext]
  Assert-True (-not (Test-Path "HKCU:\Software\Classes\$progId")) "$progId file class removed"
  $openWith = Get-ItemProperty "HKCU:\Software\Classes\$ext\OpenWithProgids" -ErrorAction SilentlyContinue
  Assert-True ($null -eq $openWith -or $null -eq $openWith.$progId) "$ext 'Open with' entry removed"
  $default = (Get-ItemProperty "HKCU:\Software\Classes\$ext" -ErrorAction SilentlyContinue).'(default)'
  Assert-True ($default -ne $progId) "$ext no longer points at COMIX"
}
Write-Host 'Installer verification PASSED.'
