$ErrorActionPreference = "Stop"
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
if(-not $env:JAVA_HOME){ $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr" }
$sdk = if($env:ANDROID_HOME){ $env:ANDROID_HOME }else{ "$env:LOCALAPPDATA\Android\Sdk" }
$bt = "$sdk\build-tools\35.0.0"
$jar = "$sdk\platforms\android-35\android.jar"
$java = "$env:JAVA_HOME\bin"
function Invoke-CheckedTool([string]$program, [string[]]$arguments){
 & $program @arguments
 if($LASTEXITCODE -ne 0){throw "$program failed with $LASTEXITCODE"}
}
$out = Join-Path $PSScriptRoot ("out\"+[guid]::NewGuid().ToString('N'))
foreach($dir in @("assets","res\drawable","classes","dex")){New-Item -ItemType Directory -Path "$out\$dir" -Force | Out-Null}
Copy-Item app/globals.css,android/index.html,public/day.svg,public/night.svg,public/icon.png "$out\assets"
Copy-Item public/fonts "$out\assets" -Recurse
Copy-Item public/icon.png "$out\res\drawable"
$apiUrl = if($env:DAYBREAK_API_URL){ $env:DAYBREAK_API_URL }elseif($env:NEXT_PUBLIC_APP_URL){ $env:NEXT_PUBLIC_APP_URL }else{ "https://family-hishab.vercel.app" }
$apiDefine = "--define:__DAYBREAK_API_URL__='$apiUrl'"
Invoke-CheckedTool "node_modules\.bin\esbuild.cmd" @("android/index.tsx","--bundle","--minify","--jsx=automatic","--target=chrome100",$apiDefine,"--outfile=$out\assets\app.js")
Invoke-CheckedTool "$java\javac.exe" @("--release","8","-encoding","UTF-8","-cp",$jar,"-d","$out\classes","android\MainActivity.java")
$classes = @(Get-ChildItem "$out\classes" -Filter *.class -Recurse | ForEach-Object { $_.FullName })
Invoke-CheckedTool "$bt\d8.bat" (@("--min-api","26","--lib",$jar,"--output","$out\dex")+$classes)
Invoke-CheckedTool "$bt\aapt.exe" @("package","-f","-M","android\AndroidManifest.xml","-I",$jar,"-A","$out\assets","-S","$out\res","-F","$out\base.apk")
Push-Location "$out\dex"
try { Invoke-CheckedTool "$bt\aapt.exe" @("add","$out\base.apk","classes.dex") }finally{ Pop-Location }
Invoke-CheckedTool "$bt\zipalign.exe" @("-f","4","$out\base.apk","$out\aligned.apk")
$keydir=Join-Path $env:LOCALAPPDATA "DaybreakBudget"
New-Item -Path $keydir -ItemType Directory -Force | Out-Null
$key = "$keydir\preview.jks"
if(!(Test-Path $key)){
 Invoke-CheckedTool "$java\keytool.exe" @("-genkeypair","-keystore",$key,"-alias","daybreak","-storepass","android","-keypass","android","-keyalg","RSA","-keysize","2048","-validity","3650","-dname","CN=Daybreak local preview")
}
Invoke-CheckedTool "$bt\apksigner.bat" @("sign","--ks",$key,"--ks-pass","pass:android","--out","public\downloads\daybreak.apk","$out\aligned.apk")
Invoke-CheckedTool "$bt\apksigner.bat" @("verify","--verbose","public\downloads\daybreak.apk")
