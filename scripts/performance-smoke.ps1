[CmdletBinding()]
param(
  [string]$Executable = '',
  [ValidateSet('large', 'small', 'chinese')]
  [string]$DocumentMode = 'large',
  [bool]$SpellCheck = $true,
  [string]$BrowserArguments = '',
  [switch]$BackgroundProfile,
  [string]$OutputPath = ''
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

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class InkstoneMemoryNative {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int command);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@

function Get-ProcessTreeSnapshot([int]$RootPid) {
  $all = Get-CimInstance Win32_Process
  $ids = [Collections.Generic.HashSet[int]]::new()
  [void]$ids.Add($RootPid)
  $changed = $true
  while ($changed) {
    $changed = $false
    foreach ($item in $all) {
      if ($ids.Contains([int]$item.ParentProcessId) -and -not $ids.Contains([int]$item.ProcessId)) {
        [void]$ids.Add([int]$item.ProcessId)
        $changed = $true
      }
    }
  }
  $live = @($ids | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
  $details = @($live | ForEach-Object {
    $proc = $_
    $item = $all | Where-Object { [int]$_.ProcessId -eq $proc.Id } | Select-Object -First 1
    $commandLine = if ($item) { [string]$item.CommandLine } else { '' }
    $kind = if ($commandLine -match '--type=([^\s]+)') {
      $matches[1]
    } elseif ($proc.ProcessName -eq 'inkstone') {
      'host'
    } else {
      'browser'
    }
    [pscustomobject]@{
      Name = $proc.ProcessName
      Kind = $kind
      ProcessId = $proc.Id
      ParentProcessId = if ($item) { [int]$item.ParentProcessId } else { $null }
      PrivateBytes = $proc.PrivateMemorySize64
      WorkingSetBytes = $proc.WorkingSet64
      CommandLine = $commandLine
    }
  } | Sort-Object PrivateBytes -Descending)
  [pscustomobject]@{
    ProcessCount = $live.Count
    PrivateBytes = [int64](($live | Measure-Object PrivateMemorySize64 -Sum).Sum)
    WorkingSetBytes = [int64](($live | Measure-Object WorkingSet64 -Sum).Sum)
    Processes = $details
  }
}

function Stop-TestProcessTree([int]$RootPid) {
  if (-not (Get-Process -Id $RootPid -ErrorAction SilentlyContinue)) {
    return
  }
  $all = Get-CimInstance Win32_Process
  $ids = [Collections.Generic.HashSet[int]]::new()
  [void]$ids.Add($RootPid)
  $changed = $true
  while ($changed) {
    $changed = $false
    foreach ($item in $all) {
      if ($ids.Contains([int]$item.ParentProcessId) -and -not $ids.Contains([int]$item.ProcessId)) {
        [void]$ids.Add([int]$item.ProcessId)
        $changed = $true
      }
    }
  }
  $ids | Sort-Object -Descending | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
}

$workspace = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (-not $Executable) {
  $release = Join-Path $workspace 'src-tauri\target\release\inkstone.exe'
  $debug = Join-Path $workspace 'src-tauri\target\debug\inkstone.exe'
  $Executable = if (Test-Path -LiteralPath $release) { $release } else { $debug }
}
if (-not (Test-Path -LiteralPath $Executable)) { throw "Inkstone executable was not found: $Executable" }
if (-not $OutputPath) {
  $OutputPath = Join-Path $workspace 'docs\performance-latest.json'
} elseif (-not [IO.Path]::IsPathRooted($OutputPath)) {
  $OutputPath = Join-Path $workspace $OutputPath
}

$testRoot = Join-Path $workspace '.test-runtime\performance-smoke'
$testRootFull = [IO.Path]::GetFullPath($testRoot)
$allowedRoot = [IO.Path]::GetFullPath((Join-Path $workspace '.test-runtime')) + [IO.Path]::DirectorySeparatorChar
if (-not $testRootFull.StartsWith($allowedRoot, [StringComparison]::OrdinalIgnoreCase)) { throw "Unsafe test root: $testRootFull" }
if (Test-Path -LiteralPath $testRootFull) { [IO.Directory]::Delete($testRootFull, $true) }
New-Item -ItemType Directory -Path (Join-Path $testRootFull 'workspace') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $testRootFull 'profile\config') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $testRootFull 'webview') -Force | Out-Null
$settings = [ordered]@{
  schemaVersion = 1
  theme = 'light'
  restoreLastSession = $false
  spellCheck = $SpellCheck
  language = 'zh-CN'
}
[IO.File]::WriteAllText(
  (Join-Path $testRootFull 'profile\config\settings.json'),
  ($settings | ConvertTo-Json),
  (New-Object Text.UTF8Encoding($false))
)

if ($DocumentMode -eq 'small') {
  $document = Join-Path $testRootFull 'workspace\small-note.md'
  [IO.File]::WriteAllText(
    $document,
    "# Small document performance`n`nA short local writing document.",
    (New-Object Text.UTF8Encoding($false))
  )
} elseif ($DocumentMode -eq 'chinese') {
  $document = Join-Path $testRootFull 'workspace\chinese-note.md'
  [IO.File]::WriteAllText(
    $document,
    "# 中文文档性能`n`n这是一份只包含中文的本地写作文档，用于验证拼写检查按需加载。",
    (New-Object Text.UTF8Encoding($false))
  )
} else {
  $document = Join-Path $testRootFull 'workspace\large-note.md'
  $sentence = 'A quiet local writing document keeps structure, rhythm, and predictable editing behavior. '
  $paragraph = $sentence * 232
  $body = [Text.StringBuilder]::new()
  [void]$body.AppendLine('# Large document performance')
  [void]$body.AppendLine()
  for ($i = 0; $i -lt 48; $i++) {
    [void]$body.AppendLine("## Section $($i + 1)")
    [void]$body.AppendLine()
    [void]$body.Append($paragraph)
  }
  [IO.File]::WriteAllText($document, $body.ToString(), (New-Object Text.UTF8Encoding($false)))
}
$sourceBytes = (Get-Item -LiteralPath $document).Length

$process = $null
$stopwatch = [Diagnostics.Stopwatch]::StartNew()
try {
  $previousDataRoot = $env:INKSTONE_DATA_ROOT
  $previousWebviewRoot = $env:WEBVIEW2_USER_DATA_FOLDER
  $previousDebugArgs = $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
  try {
    $env:INKSTONE_DATA_ROOT = Join-Path $testRootFull 'profile'
    $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $testRootFull 'webview'
    if ($BrowserArguments) {
      $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $BrowserArguments
    } else {
      Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
    }
    $process = Start-Process -FilePath $Executable -ArgumentList @('"' + $document + '"') -WindowStyle Hidden -PassThru
  } finally {
    $env:INKSTONE_DATA_ROOT = $previousDataRoot
    $env:WEBVIEW2_USER_DATA_FOLDER = $previousWebviewRoot
    if ($null -eq $previousDebugArgs) { Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue }
    else { $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $previousDebugArgs }
  }

  $deadline = [DateTime]::UtcNow.AddSeconds(15)
  do {
    Start-Sleep -Milliseconds 50
    $current = Get-Process -Id $process.Id -ErrorAction SilentlyContinue
    if (-not $current) { throw 'Inkstone exited before opening its main window.' }
  } while ($current.MainWindowHandle -eq 0 -and [DateTime]::UtcNow -lt $deadline)
  if ($current.MainWindowHandle -eq 0) { throw 'Inkstone did not open a main window within 15 seconds.' }
  $stopwatch.Stop()
  $startupMilliseconds = [math]::Round($stopwatch.Elapsed.TotalMilliseconds, 1)
  Start-Sleep -Milliseconds 1800

  $snapshot = Get-ProcessTreeSnapshot -RootPid $process.Id
  $root = Get-Process -Id $process.Id -ErrorAction SilentlyContinue
  if (-not $root) { throw 'Inkstone exited before the memory snapshot.' }
  $backgroundSnapshot = $null
  $restoredSnapshot = $null
  if ($BackgroundProfile) {
    if ($current.MainWindowHandle -eq 0) { throw 'Main window handle is unavailable for background memory profiling.' }
    [void][InkstoneMemoryNative]::ShowWindow([IntPtr]$current.MainWindowHandle, 6)
    Start-Sleep -Seconds 10
    $current = Get-Process -Id $process.Id -ErrorAction SilentlyContinue
    if (-not $current) { throw 'Inkstone exited during background memory profiling.' }
    $backgroundSnapshot = Get-ProcessTreeSnapshot -RootPid $process.Id
    $backgroundSnapshot | Add-Member -NotePropertyName Minimized -NotePropertyValue ([InkstoneMemoryNative]::IsIconic([IntPtr]$current.MainWindowHandle))
    [void][InkstoneMemoryNative]::ShowWindow([IntPtr]$current.MainWindowHandle, 9)
    [void][InkstoneMemoryNative]::SetForegroundWindow([IntPtr]$current.MainWindowHandle)
    Start-Sleep -Seconds 5
    $current = Get-Process -Id $process.Id -ErrorAction SilentlyContinue
    if (-not $current) { throw 'Inkstone exited while restoring foreground memory mode.' }
    $restoredSnapshot = Get-ProcessTreeSnapshot -RootPid $process.Id
  }

  $backgroundReductionPercent = if ($backgroundSnapshot -and $snapshot.PrivateBytes -gt 0) {
    [math]::Round((1 - ($backgroundSnapshot.PrivateBytes / $snapshot.PrivateBytes)) * 100, 1)
  } else {
    $null
  }
  $result = [pscustomobject]@{
    GeneratedAt = [DateTime]::UtcNow.ToString('o')
    Executable = $Executable
    ExecutableBytes = (Get-Item -LiteralPath $Executable).Length
    ExecutableSha256 = (Get-Sha256Hex -Path $Executable)
    DocumentMode = $DocumentMode
    SpellCheck = $SpellCheck
    BrowserArguments = $BrowserArguments
    DocumentBytes = $sourceBytes
    StartupMilliseconds = $startupMilliseconds
    RootPrivateBytes = $root.PrivateMemorySize64
    RootWorkingSetBytes = $root.WorkingSet64
    TreePrivateBytes = $snapshot.PrivateBytes
    TreeWorkingSetBytes = $snapshot.WorkingSetBytes
    ProcessCount = $snapshot.ProcessCount
    Processes = $snapshot.Processes
    BackgroundProfile = [bool]$BackgroundProfile
    BackgroundReductionPercent = $backgroundReductionPercent
    Background = $backgroundSnapshot
    RestoredAfterBackground = $restoredSnapshot
  }
  [IO.File]::WriteAllText(
    $OutputPath,
    ($result | ConvertTo-Json -Depth 5),
    [Text.UTF8Encoding]::new($false)
  )
  $result | Select-Object DocumentMode, SpellCheck, DocumentBytes, StartupMilliseconds, RootPrivateBytes, RootWorkingSetBytes, TreePrivateBytes, TreeWorkingSetBytes, ProcessCount | Format-List
  $snapshot.Processes | Group-Object Kind | ForEach-Object {
    [pscustomobject]@{
      Kind = $_.Name
      Processes = $_.Count
      PrivateMB = [math]::Round((($_.Group | Measure-Object PrivateBytes -Sum).Sum / 1MB), 1)
      WorkingSetMB = [math]::Round((($_.Group | Measure-Object WorkingSetBytes -Sum).Sum / 1MB), 1)
    }
  } | Format-Table -AutoSize
  if ($backgroundSnapshot) {
    $backgroundSnapshot | Select-Object Minimized, ProcessCount, PrivateBytes, WorkingSetBytes | Format-List
    "BackgroundPrivateReductionPercent: $backgroundReductionPercent"
  }
  if ($restoredSnapshot) {
    $restoredSnapshot | Select-Object ProcessCount, PrivateBytes, WorkingSetBytes | Format-List
  }
  if ($startupMilliseconds -gt 1500) { throw "Startup budget exceeded: $startupMilliseconds ms" }
  if ($result.RootPrivateBytes -gt (200 * 1024 * 1024)) { throw "Root private memory exceeded 200 MB: $($result.RootPrivateBytes)" }
} finally {
  $stopwatch.Stop()
  if ($process) { Stop-TestProcessTree -RootPid $process.Id }
  Start-Sleep -Milliseconds 700
  if (Test-Path -LiteralPath $testRootFull) {
    if (-not $testRootFull.StartsWith($allowedRoot, [StringComparison]::OrdinalIgnoreCase)) {
      throw "Refusing to remove unsafe test path: $testRootFull"
    }
    [IO.Directory]::Delete($testRootFull, $true)
  }
  if ($process -and (Get-Process -Id $process.Id -ErrorAction SilentlyContinue)) {
    throw "Inkstone performance test process is still running: $($process.Id)"
  }
}