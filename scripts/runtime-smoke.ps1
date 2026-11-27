[CmdletBinding()]
param(
    [string]$Executable = ''
)

$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (-not $Executable) {
    $release = Join-Path $workspace 'src-tauri\target\release\inkstone.exe'
    $debug = Join-Path $workspace 'src-tauri\target\debug\inkstone.exe'
    $Executable = if (Test-Path -LiteralPath $release) { $release } else { $debug }
}
if (-not (Test-Path -LiteralPath $Executable)) {
    throw "Inkstone executable was not found: $Executable"
}

$testRoot = Join-Path $workspace '.test-runtime\runtime-smoke'
$resolvedWorkspace = (Resolve-Path -LiteralPath $workspace).Path
$profileRoot = Join-Path $testRoot 'profile'
$documentPath = Join-Path $testRoot 'document.md'
if (Test-Path -LiteralPath $testRoot) {
    $resolvedTestRoot = (Resolve-Path -LiteralPath $testRoot).Path
    if (-not $resolvedTestRoot.StartsWith($resolvedWorkspace + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to clean unexpected test path: $resolvedTestRoot"
    }
    [System.IO.Directory]::Delete($resolvedTestRoot, $true)
}
New-Item -ItemType Directory -Path $testRoot -Force | Out-Null
[System.IO.File]::WriteAllText($documentPath, "# Inkstone Runtime Smoke`r`n`r`nLocal startup verification.", (New-Object System.Text.UTF8Encoding($false)))

$process = $null
$stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
try {
    $previousDataRoot = $env:INKSTONE_DATA_ROOT
    try {
        $env:INKSTONE_DATA_ROOT = $profileRoot
        $process = Start-Process -FilePath $Executable -ArgumentList @('"' + $documentPath + '"') -WindowStyle Hidden -PassThru
    } finally {
        $env:INKSTONE_DATA_ROOT = $previousDataRoot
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
    Start-Sleep -Milliseconds 1500
    $current = Get-Process -Id $process.Id -ErrorAction SilentlyContinue
    if (-not $current) { throw 'Inkstone exited after opening its main window.' }
    [pscustomobject]@{
        Executable = $Executable
        StartupMilliseconds = $startupMilliseconds
        WorkingSetBytes = $current.WorkingSet64
        PrivateMemoryBytes = $current.PrivateMemorySize64
        MainWindowTitle = $current.MainWindowTitle
    } | Format-List
    if ($stopwatch.Elapsed.TotalSeconds -gt 1.5) {
        throw "Startup budget exceeded: $([math]::Round($stopwatch.Elapsed.TotalSeconds, 2))s"
    }
} finally {
    $stopwatch.Stop()
    if ($process) {
        if (Get-Process -Id $process.Id -ErrorAction SilentlyContinue) {
            & taskkill.exe /PID $process.Id /T /F *> $null
        }
        for ($attempt = 0; $attempt -lt 50; $attempt++) {
            if (-not (Get-Process -Id $process.Id -ErrorAction SilentlyContinue)) { break }
            Start-Sleep -Milliseconds 100
        }
        if (Get-Process -Id $process.Id -ErrorAction SilentlyContinue) {
            throw "Inkstone test process is still running: $($process.Id)"
        }
    }
    if (Test-Path -LiteralPath $testRoot) {
        $resolvedTestRoot = (Resolve-Path -LiteralPath $testRoot).Path
        if (-not $resolvedTestRoot.StartsWith($resolvedWorkspace + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
            throw "Refusing to remove unexpected test path: $resolvedTestRoot"
        }
        [System.IO.Directory]::Delete($resolvedTestRoot, $true)
    }
}

