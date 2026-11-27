$ErrorActionPreference = 'Stop'
$TauriArgs = @($args)
$workspace = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$rustRoot = 'D:\dev\lang\rust'
$vcvars = 'D:\dev\ide\vs2022-buildtools\VC\Auxiliary\Build\vcvars64.bat'

if (-not (Test-Path -LiteralPath $vcvars)) {
    throw "Visual Studio Build Tools environment not found: $vcvars"
}
if (-not (Test-Path -LiteralPath (Join-Path $rustRoot 'cargo\bin\cargo.exe'))) {
    throw "Rust toolchain not found under $rustRoot"
}

$env:RUSTUP_HOME = Join-Path $rustRoot 'rustup'
$env:CARGO_HOME = Join-Path $rustRoot 'cargo'
$env:PATH = (Join-Path $rustRoot 'cargo\bin') + ';' + $env:PATH

$sdkBinRoot = 'C:\Program Files (x86)\Windows Kits\10\bin'
$sdkVersion = Get-ChildItem -LiteralPath $sdkBinRoot -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'x64\rc.exe') } |
    Sort-Object Name -Descending |
    Select-Object -First 1
if ($sdkVersion) {
    $env:RC = Join-Path $sdkVersion.FullName 'x64\rc.exe'
}

$escapedArgs = @($TauriArgs | ForEach-Object {
    if ($_ -match '[\s"]') {
        '"' + ($_ -replace '"', '\"') + '"'
    } else {
        $_
    }
})
$commandLine = 'call "' + $vcvars + '" >nul && npm run tauri -- ' + ($escapedArgs -join ' ')

Push-Location $workspace
try {
    & cmd.exe /d /s /c $commandLine
    $code = $LASTEXITCODE
} finally {
    Pop-Location
}
exit $code




