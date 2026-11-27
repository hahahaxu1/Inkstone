[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$rustRoot = 'D:\dev\lang\rust'
$vcvars = 'D:\dev\ide\vs2022-buildtools\VC\Auxiliary\Build\vcvars64.bat'

Push-Location $workspace
try {
    npm run build:web
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }

    npm test
    if ($LASTEXITCODE -ne 0) { throw 'Frontend tests failed' }

    node scripts\check-ui-emoji.mjs
    if ($LASTEXITCODE -ne 0) { throw 'UI emoji guard failed' }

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
    $commandLine = 'call "' + $vcvars + '" >nul && cargo fmt --manifest-path "src-tauri\Cargo.toml" --all -- --check && cargo test --manifest-path "src-tauri\Cargo.toml" && cargo clippy --manifest-path "src-tauri\Cargo.toml" --all-targets -- -D warnings'
    & cmd.exe /d /s /c $commandLine
    if ($LASTEXITCODE -ne 0) { throw 'Rust verification failed' }
} finally {
    Pop-Location
}

