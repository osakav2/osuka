$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$runtime = Join-Path $root 'node_modules/electron/dist'
$pkg = Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
if (-not (Test-Path -LiteralPath (Join-Path $runtime 'electron.exe'))) {
  Push-Location -LiteralPath $root
  try { node -e "require('electron')"; if ($LASTEXITCODE -ne 0) { throw 'Official Electron runtime install failed.' } }
  finally { Pop-Location }
}
if (-not (Test-Path -LiteralPath (Join-Path $runtime 'electron.exe'))) { throw 'Run npm ci on Windows x64 first.' }
$actual = (Get-Content -LiteralPath (Join-Path $runtime 'version') -Raw).Trim()
if ($actual -ne $pkg.devDependencies.electron) { throw 'Electron runtime does not match the pinned version.' }
$dist = Join-Path $root 'dist'
$out = Join-Path $dist ('Osuka-' + $pkg.version + '-Windows-x64')
if (Test-Path -LiteralPath $out) { throw 'Build folder already exists. Use a fresh checkout or move the old build yourself.' }
New-Item -ItemType Directory -Path $out -Force | Out-Null
Get-ChildItem -LiteralPath $runtime -Force | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $out -Recurse }
Rename-Item -LiteralPath (Join-Path $out 'electron.exe') -NewName 'Osuka.exe'
$resources = Join-Path $out 'resources'
$target = Join-Path $resources 'app'
New-Item -ItemType Directory -Path (Join-Path $target 'src') -Force | Out-Null
foreach ($f in @('main.mjs','updates.mjs','package.json','LICENSE')) { Copy-Item -LiteralPath (Join-Path $root $f) -Destination $target }
Get-ChildItem -LiteralPath (Join-Path $root 'src') -File | Where-Object { $_.Extension -in @('.mjs','.json','.html','.css','.svg','.ico','.png') } | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $target 'src') }
$dep = Join-Path $root 'node_modules/rosu-pp-js'
if (-not (Test-Path -LiteralPath (Join-Path $dep 'rosu_pp_js_bg.wasm'))) { throw 'Pinned offline calculation library missing; run npm ci.' }
$depTarget = Join-Path $target 'node_modules/rosu-pp-js'
New-Item -ItemType Directory -Path $depTarget -Force | Out-Null
foreach ($f in @('LICENSE','package.json','rosu_pp_js.js','rosu_pp_js_bg.wasm')) { Copy-Item -LiteralPath (Join-Path $dep $f) -Destination $depTarget }
Copy-Item -LiteralPath (Join-Path $root 'README.md') -Destination $out
$zip = "$out.zip"
Compress-Archive -LiteralPath $out -DestinationPath $zip -CompressionLevel Optimal
$hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -LiteralPath "$zip.sha256" -Value ($hash+'  '+(Split-Path -Leaf $zip)) -Encoding ascii
Write-Host "Release: $zip"
Write-Host "SHA256: $hash"
