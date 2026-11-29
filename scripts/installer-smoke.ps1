[CmdletBinding()]
param(
  [string]$Installer = ''
)

$ErrorActionPreference = 'Stop'

function Get-Sha256Hex([string]$Path) {
  $stream = [IO.File]::OpenRead($Path)
  try {
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
      return ([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-', '')
    } finally {
      $sha.Dispose()
    }
  } finally {
    $stream.Dispose()
  }
}
$workspace = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (-not $Installer) {
  $Installer = Join-Path $workspace 'src-tauri\target\release\bundle\nsis\Inkstone_0.1.1_x64-setup.exe'
}
if (-not (Test-Path -LiteralPath $Installer)) { throw "Installer was not found: $Installer" }
$existing = Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' -ErrorAction SilentlyContinue |
  ForEach-Object { $item = Get-ItemProperty $_.PSPath; if ($item.DisplayName -eq 'Inkstone') { $item } }
if ($existing) { throw 'An Inkstone installation already exists. Refusing to overwrite the user installation during smoke testing.' }

$testRoot = Join-Path $workspace '.test-runtime\install-smoke'
$testRootFull = [IO.Path]::GetFullPath($testRoot)
$allowedRoot = [IO.Path]::GetFullPath((Join-Path $workspace '.test-runtime')) + [IO.Path]::DirectorySeparatorChar
if (-not $testRootFull.StartsWith($allowedRoot, [StringComparison]::OrdinalIgnoreCase)) { throw "Unsafe test root: $testRootFull" }
if (Test-Path -LiteralPath $testRootFull) { [IO.Directory]::Delete($testRootFull, $true) }
New-Item -ItemType Directory -Path $testRootFull -Force | Out-Null
$installDir = Join-Path $testRootFull 'Inkstone'
$appExe = Join-Path $installDir 'inkstone.exe'
$uninstaller = Join-Path $installDir 'uninstall.exe'

function Wait-File([string]$Path, [int]$Seconds = 60) {
  $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
  do {
    if (Test-Path -LiteralPath $Path) { return }
    Start-Sleep -Milliseconds 150
  } while ([DateTime]::UtcNow -lt $deadline)
  throw "Timed out waiting for $Path"
}

try {
  $install = Start-Process -FilePath $Installer -ArgumentList @('/S', "/D=$installDir") -WindowStyle Hidden -PassThru -Wait
  if ($install.ExitCode -ne 0) { throw "Installer exited with code $($install.ExitCode)" }
  Wait-File $appExe
  Wait-File $uninstaller
  $installedExecutableSha256 = Get-Sha256Hex -Path $appExe

  $association = Get-ItemProperty 'HKCU:\Software\Classes\.md' -ErrorAction SilentlyContinue
  $progId = Get-ItemProperty 'HKCU:\Software\Classes\Markdown Document' -ErrorAction SilentlyContinue
  $openWith = Get-ItemProperty 'HKCU:\Software\Classes\.md\OpenWithProgids' -ErrorAction SilentlyContinue
  $command = Get-ItemProperty 'HKCU:\Software\Classes\Markdown Document\shell\open\command' -ErrorAction SilentlyContinue
  $shellNew = Get-ItemProperty 'HKCU:\Software\Classes\.md\ShellNew' -ErrorAction SilentlyContinue
  $uninstallEntry = Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' -ErrorAction SilentlyContinue |
    ForEach-Object { $item = Get-ItemProperty $_.PSPath; if ($item.DisplayName -eq 'Inkstone') { $item } } |
    Select-Object -First 1

  $fileAssociation = $association.'(default)' -eq 'Markdown Document' -and $null -ne $progId
  $openWithCommand = $command.'(default)' -like "*$appExe*"
  $explorerNew = $null -ne $shellNew.NullFile
  if (-not $fileAssociation) { throw 'Markdown file association was not registered.' }
  if (-not $openWithCommand) { throw 'Open With command was not registered for the installed executable.' }
  if (-not $explorerNew) { throw 'Explorer New Markdown registration was not created.' }
  if (-not $uninstallEntry) { throw 'Uninstall registry entry was not created.' }

  & (Join-Path $PSScriptRoot 'runtime-smoke.ps1') -Executable $appExe

  Get-Process -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -and $_.Path.StartsWith($installDir, [StringComparison]::OrdinalIgnoreCase) } |
    Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 700
  $unlockDeadline = [DateTime]::UtcNow.AddSeconds(15)
  do {
    $unlocked = $false
    try {
      $stream = [IO.File]::Open($appExe, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
      $stream.Dispose()
      $unlocked = $true
    } catch {
      Start-Sleep -Milliseconds 250
    }
  } while (-not $unlocked -and [DateTime]::UtcNow -lt $unlockDeadline)
  if (-not $unlocked) { throw 'Installed executable remained locked before uninstall.' }

  $removed = $false
  for ($attempt = 0; $attempt -lt 3; $attempt += 1) {
    $uninstall = Start-Process -FilePath $uninstaller -ArgumentList @('/S') -WindowStyle Hidden -PassThru -Wait
    if ($uninstall.ExitCode -ne 0) { throw "Uninstaller exited with code $($uninstall.ExitCode)" }
    $deadline = [DateTime]::UtcNow.AddSeconds(20)
    do {
      if (-not (Test-Path -LiteralPath $appExe)) { $removed = $true; break }
      Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    if ($removed) { break }
    Start-Sleep -Milliseconds 1200
  }
  if (-not $removed) { throw 'Uninstaller did not remove the installed executable after retries.' }

  $associationAfter = Get-ItemProperty 'HKCU:\Software\Classes\.md' -ErrorAction SilentlyContinue
  $progIdAfter = Get-ItemProperty 'HKCU:\Software\Classes\Markdown Document' -ErrorAction SilentlyContinue
  $commandAfter = Get-ItemProperty 'HKCU:\Software\Classes\Markdown Document\shell\open\command' -ErrorAction SilentlyContinue
  $shellNewAfter = Get-ItemProperty 'HKCU:\Software\Classes\.md\ShellNew' -ErrorAction SilentlyContinue
  if ($associationAfter.'(default)' -eq 'Markdown Document' -or $progIdAfter) { throw 'Markdown ProgID survived uninstall.' }
  if ($commandAfter) { throw 'Open With command survived uninstall.' }
  if ($null -ne $shellNewAfter.NullFile) { throw 'Explorer New Markdown registration survived uninstall.' }

  $result = [pscustomobject]@{
    GeneratedAt = [DateTime]::UtcNow.ToString('o')
    Installer = $Installer
    InstallerBytes = (Get-Item -LiteralPath $Installer).Length
    InstallerSha256 = (Get-Sha256Hex -Path $Installer)
    InstalledExecutable = $appExe
    InstalledExecutableSha256 = $installedExecutableSha256
    FileAssociation = $fileAssociation
    ExplorerNew = $explorerNew
    OpenWith = $openWithCommand
    UninstallEntry = $true
    InstalledRuntimeSmoke = $true
    Uninstalled = $true
  }
  [IO.File]::WriteAllText(
    (Join-Path $workspace 'docs\installer-smoke-latest.json'),
    ($result | ConvertTo-Json -Depth 4),
    [Text.UTF8Encoding]::new($false)
  )
  $result | Format-List
} finally {
  if (Test-Path -LiteralPath $uninstaller) {
    Start-Process -FilePath $uninstaller -ArgumentList @('/S') -WindowStyle Hidden -Wait -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 700
  }
  if (Get-Process inkstone -ErrorAction SilentlyContinue) {
    Get-Process inkstone | Where-Object { $_.Path -and $_.Path.StartsWith($installDir, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path -LiteralPath $testRootFull) {
    if (-not $testRootFull.StartsWith($allowedRoot, [StringComparison]::OrdinalIgnoreCase)) { throw "Refusing to remove unsafe test path: $testRootFull" }
    [IO.Directory]::Delete($testRootFull, $true)
  }
}
