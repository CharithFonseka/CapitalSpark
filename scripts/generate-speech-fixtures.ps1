param([string]$OutputDirectory = 'test-results\fixtures')
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.Speech
$folder = New-Item -ItemType Directory -Force $OutputDirectory
$countries = Get-Content -Raw -Encoding utf8 public/countries.json | ConvertFrom-Json
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
try {
    Write-Host "Generating $($countries.Count) synthetic examples using $($voice.Voice.Name)"
    foreach ($country in $countries) {
        $voice.SetOutputToWaveFile((Join-Path $folder.FullName ($country.code + '.wav')), $format)
        $voice.Speak($country.capital)
        $voice.SetOutputToNull()
    }
} finally {
    $voice.Dispose()
}
Write-Host "Fixtures written to $($folder.FullName)"
