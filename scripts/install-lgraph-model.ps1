param([string]$Archive)
$ErrorActionPreference = 'Stop'

$repository = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$model = 'vosk-model-en-us-0.22-lgraph'
$expectedSha256 = 'D9838B4AAA82A75C4A17F5ACA300EACA129AAAB2A7CBF951BAFBB500EB9C4334'
$cache = Join-Path $repository 'test-results/model-downloads'
New-Item -ItemType Directory -Force $cache | Out-Null

if ($Archive) {
    $zip = (Resolve-Path -LiteralPath $Archive).Path
} else {
    $zip = Join-Path $cache "$model.zip"
    if (!(Test-Path -LiteralPath $zip)) {
        $partial = "$zip.part"
        curl.exe -fL --retry 2 --output $partial "https://alphacephei.com/vosk/models/$model.zip"
        if ($LASTEXITCODE -ne 0) { throw 'Vosk model download failed.' }
        Move-Item -LiteralPath $partial -Destination $zip -Force
    }
}

if ((Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash -ne $expectedSha256) {
    throw "Unexpected SHA-256 for $zip. Use the verified official model archive."
}

# Extract to a fresh local directory so an incomplete previous extraction cannot affect the model.
$extract = Join-Path $cache ("extract-" + [Guid]::NewGuid().ToString('N'))
Expand-Archive -LiteralPath $zip -DestinationPath $extract
$folder = Join-Path $extract $model
$graph = Join-Path $folder 'graph/Gr.fst'
if (!(Test-Path -LiteralPath $graph)) { throw 'The archive does not contain the expected Vosk dynamic graph.' }

$target = Join-Path $repository "public/models/$model.tar.gz"
$temporaryArchive = Join-Path $cache "$model.tar.gz.part"
tar.exe -czf $temporaryArchive -C $extract $model
if ($LASTEXITCODE -ne 0) { throw 'Could not package the model for Vosk Browser.' }
Move-Item -LiteralPath $temporaryArchive -Destination $target -Force

$report = Join-Path $repository 'public/vocabulary-report-lgraph.json'
node (Join-Path $PSScriptRoot 'audit-vocabulary.mjs') $graph $report
if ($LASTEXITCODE -ne 0) { throw 'Could not audit the model vocabulary.' }
Write-Host "Installed $model. Run npm run build, then select the dynamic-graph model in the speech lab."
