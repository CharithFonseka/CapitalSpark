param([string]$OutputDirectory = 'test-results\pronunciation-validation-fixtures')
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.Speech
$folder = New-Item -ItemType Directory -Force $OutputDirectory
$countries = Get-Content -Raw -Encoding utf8 public/countries.json | ConvertFrom-Json
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
function Write-Fixture([string]$Name, [string]$Text) {
    $voice.SetOutputToWaveFile((Join-Path $folder.FullName ($Name + '.wav')), $format)
    $voice.Speak($Text)
    $voice.SetOutputToNull()
}
try {
    $voice.Rate = 2
    foreach ($country in ($countries | Where-Object code -in 'bi','cm','sz','fm','md','nr','pw','py','tg','to','ye','lk')) {
        Write-Fixture ($country.code + '-fast') $country.capital
    }
    $voice.Rate = 0
    $cases = [ordered]@{
        'md-ascii' = 'Chisinau'
        'md-alt' = 'Kishinev'
        'lk-colombo' = 'Colombo'
        'lk-kotte' = 'Kotte'
        'negative-two' = 'Tokyo or London'
        'negative-unknown' = 'I do not know'
        'negative-london' = 'London'
        'negative-kuala' = 'Kuala Lumpur'
        'negative-tehran' = 'Tehran'
        'negative-yaounde-mb' = 'Yaounde or Mbabane'
    }
    foreach ($name in $cases.Keys) { Write-Fixture $name $cases[$name] }
} finally {
    $voice.Dispose()
}
Write-Host "Validation fixtures written to $($folder.FullName)"
