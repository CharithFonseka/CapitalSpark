param([string]$OutputDirectory = 'test-results\fixtures', [switch]$FocusOnly)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.Speech
$folder = New-Item -ItemType Directory -Force $OutputDirectory
$countries = Get-Content -Raw -Encoding utf8 public/countries.json | ConvertFrom-Json
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
try {
    Write-Host "Generating synthetic examples using $($voice.Voice.Name)"
    $selected = if ($FocusOnly) { $countries | Where-Object { $_.code -eq 'lk' } } else { $countries }
    foreach ($country in $selected) {
        $file = Join-Path $folder.FullName ($country.code + '.wav')
        if ($FocusOnly -and (Test-Path -LiteralPath $file)) { continue }
        $voice.SetOutputToWaveFile($file, $format)
        $voice.Speak($country.capital)
        $voice.SetOutputToNull()
    }
    $focus = [ordered]@{
        'lk-kotte' = 'Kotte'
        'lk-jayewardenepura' = 'Sri Jayewardenepura Kotte'
        'lk-jayawardhanapura' = 'Sri Jayawardhanapura Kotte'
        'lk-jayawardenapura' = 'Sri Jayawardenapura Kotte'
        'lk-it-is-kotte' = 'It is Kotte'
        'lk-colombo' = 'Colombo'
        'country-lk' = 'Sri Lanka'
        'country-jp' = 'Japan'
        'country-in' = 'India'
        'country-gb' = 'United Kingdom'
    }
    foreach ($name in $focus.Keys) {
        $voice.SetOutputToWaveFile((Join-Path $folder.FullName ($name + '.wav')), $format)
        $voice.Speak($focus[$name])
        $voice.SetOutputToNull()
    }
} finally {
    $voice.Dispose()
}
Write-Host "Fixtures written to $($folder.FullName)"
