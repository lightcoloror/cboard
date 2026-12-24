param(
  [Parameter(Mandatory=$true)][string]$Jobs,
  [Parameter(Mandatory=$true)][string]$VoiceName
)
$ErrorActionPreference = 'Stop'
$phrases = Get-Content -LiteralPath $Jobs -Raw -Encoding UTF8 | ConvertFrom-Json
$directory = Split-Path -Parent $Jobs
$voice = New-Object -ComObject SAPI.SpVoice
$token = New-Object -ComObject SAPI.SpObjectToken
$token.SetId("HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech_OneCore\Voices\Tokens\$VoiceName", '', $false)
$voice.Voice = $token
$voice.Rate = -1
Write-Output $voice.Voice.GetDescription()

foreach ($phrase in $phrases.PSObject.Properties) {
  $stream = New-Object -ComObject SAPI.SpFileStream
  $path = Join-Path $directory ([System.IO.Path]::ChangeExtension($phrase.Value, '.wav'))
  try {
    $stream.Open($path, 3, $false)
    $voice.AudioOutputStream = $stream
    [void]$voice.Speak($phrase.Name, 16) # SVSFIsNotXML
  } finally {
    $stream.Close()
  }
}
