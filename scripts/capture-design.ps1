[CmdletBinding()]
param(
    [int]$Width = 1440,
    [int]$Height = 900
)

$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$designRoot = Join-Path $workspace 'design'
$htmlPath = Join-Path $designRoot 'index.html'
$shotRoot = Join-Path $designRoot 'screenshots'
$tempRoot = Join-Path $workspace '.tmp'
$profileDir = Join-Path $tempRoot 'design-edge-profile'
$edge = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'

if (-not (Test-Path -LiteralPath $edge)) {
    throw "Microsoft Edge not found at $edge"
}

New-Item -ItemType Directory -Force -Path $shotRoot, $tempRoot | Out-Null

# Clean only the dedicated review profile from an interrupted prior run.
if (Test-Path -LiteralPath $profileDir) {
    $resolvedProfile = (Resolve-Path -LiteralPath $profileDir).Path
    $workspacePrefix = $workspace.TrimEnd('\') + '\'
    if (-not $resolvedProfile.StartsWith($workspacePrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to remove profile outside workspace: $resolvedProfile"
    }
    Remove-Item -LiteralPath $resolvedProfile -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $profileDir | Out-Null

$baseUri = [System.Uri]::new($htmlPath).AbsoluteUri
$captures = @(
    @{ Name = 'folio-light-editor'; Concept = 'folio'; Theme = 'light'; State = 'editor' },
    @{ Name = 'folio-dark-editor'; Concept = 'folio'; Theme = 'dark'; State = 'editor' },
    @{ Name = 'studio-light-editor'; Concept = 'studio'; Theme = 'light'; State = 'editor' },
    @{ Name = 'studio-dark-editor'; Concept = 'studio'; Theme = 'dark'; State = 'editor' },
    @{ Name = 'focus-light-editor'; Concept = 'focus'; Theme = 'light'; State = 'editor' },
    @{ Name = 'focus-dark-editor'; Concept = 'focus'; Theme = 'dark'; State = 'editor' },
    @{ Name = 'folio-light-source'; Concept = 'folio'; Theme = 'light'; State = 'source' },
    @{ Name = 'folio-light-find'; Concept = 'folio'; Theme = 'light'; State = 'find' },
    @{ Name = 'folio-light-table'; Concept = 'folio'; Theme = 'light'; State = 'table' },
    @{ Name = 'folio-light-image'; Concept = 'folio'; Theme = 'light'; State = 'image' },
    @{ Name = 'folio-light-preferences'; Concept = 'folio'; Theme = 'light'; State = 'preferences' },
    @{ Name = 'folio-light-export'; Concept = 'folio'; Theme = 'light'; State = 'export' }
)

function Get-ProjectEdgeProcesses {
    Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($profileDir, [System.StringComparison]::OrdinalIgnoreCase) }
}

function Stop-ProjectEdgeProcesses {
    $projectProcesses = @(Get-ProjectEdgeProcesses)
    foreach ($item in $projectProcesses) {
        & taskkill.exe /PID $item.ProcessId /T /F *> $null
    }
    if (@(Get-ProjectEdgeProcesses).Count -gt 0) {
        Start-Sleep -Milliseconds 300
    }
    return @(Get-ProjectEdgeProcesses).Count
}

try {
    foreach ($capture in $captures) {
        $outputPath = Join-Path $shotRoot ($capture.Name + '.png')
        if (Test-Path -LiteralPath $outputPath) { Remove-Item -LiteralPath $outputPath -Force }
        $url = "${baseUri}?concept=$($capture.Concept)&theme=$($capture.Theme)&state=$($capture.State)&review=0"
        $arguments = @(
            '--headless',
            '--hide-scrollbars',
            '--no-first-run',
            '--disable-extensions',
            '--disable-background-networking',
            '--disable-component-update',
            '--force-device-scale-factor=1',
            "--window-size=$Width,$Height",
            "--user-data-dir=$profileDir",
            "--screenshot=$outputPath",
            $url
        )
        & $edge @arguments *> $null
        $deadline = [DateTime]::UtcNow.AddSeconds(30)
        while (-not (Test-Path -LiteralPath $outputPath) -and [DateTime]::UtcNow -lt $deadline) {
            Start-Sleep -Milliseconds 150
        }
        if (-not (Test-Path -LiteralPath $outputPath)) {
            Stop-ProjectEdgeProcesses | Out-Null
            throw "Timed out capturing $($capture.Name)"
        }
        Start-Sleep -Milliseconds 250
        Stop-ProjectEdgeProcesses | Out-Null
        $size = (Get-Item -LiteralPath $outputPath).Length
        if ($size -lt 10000) {
            throw "Screenshot appears incomplete: $outputPath ($size bytes)"
        }
        Write-Output ("{0}: {1:N1} KB" -f $capture.Name, ($size / 1KB))
    }
}
finally {
    $remaining = Stop-ProjectEdgeProcesses
    if ($remaining -ne 0) {
        throw "Failed to clean $remaining project Edge process(es)"
    }
    if (Test-Path -LiteralPath $profileDir) {
        $resolvedProfile = (Resolve-Path -LiteralPath $profileDir).Path
        $workspacePrefix = $workspace.TrimEnd('\') + '\'
        if ($resolvedProfile.StartsWith($workspacePrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
            Remove-Item -LiteralPath $resolvedProfile -Recurse -Force
        }
    }
}






