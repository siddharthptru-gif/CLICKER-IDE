# Generates a SELF-SIGNED Authenticode code-signing certificate for CLICKER IDE.
#
# A self-signed cert produces a genuinely *signed* binary, but Windows only
# *trusts* it on machines where the matching public cert (.cer) has been imported
# into "Trusted Root Certification Authorities" (and ideally "Trusted Publishers").
# It removes the "Unknown Publisher" prompt only on those machines. For a globally
# trusted signature you need a CA-issued (OV/EV) certificate instead.
#
# Usage (from apps/desktop):
#   powershell -ExecutionPolicy Bypass -File scripts/make-codesign-cert.ps1
#
# Outputs (into build-certs/, which is gitignored):
#   clicker-codesign.pfx  - private key + cert, used by electron-builder to sign
#   clicker-codesign.cer  - public cert, import this to trust the signature
#   .pfx-password         - the password protecting the .pfx

param(
  [string]$Subject  = "CN=Clicker, O=Clicker Software, C=US",
  [string]$Password = "Clicker!Sign2026",
  [int]$Years       = 5
)

$ErrorActionPreference = "Stop"

$outDir = Join-Path $PSScriptRoot "..\build-certs"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$pfxPath = Join-Path $outDir "clicker-codesign.pfx"
$cerPath = Join-Path $outDir "clicker-codesign.cer"
$pwdPath = Join-Path $outDir ".pfx-password"

Write-Host "Creating self-signed code-signing certificate: $Subject"
$cert = New-SelfSignedCertificate `
  -Type CodeSigningCert `
  -Subject $Subject `
  -KeyAlgorithm RSA `
  -KeyLength 2048 `
  -HashAlgorithm SHA256 `
  -KeyExportPolicy Exportable `
  -KeyUsage DigitalSignature `
  -CertStoreLocation "Cert:\CurrentUser\My" `
  -NotAfter (Get-Date).AddYears($Years) `
  -FriendlyName "CLICKER IDE Code Signing"

$securePwd = ConvertTo-SecureString -String $Password -Force -AsPlainText
Export-PfxCertificate -Cert $cert -FilePath $pfxPath -Password $securePwd | Out-Null
Export-Certificate   -Cert $cert -FilePath $cerPath -Type CERT          | Out-Null
Set-Content -Path $pwdPath -Value $Password -NoNewline

Write-Host ""
Write-Host "Thumbprint : $($cert.Thumbprint)"
Write-Host "PFX        : $pfxPath"
Write-Host "Public CER : $cerPath"
Write-Host "Password   : $Password  (also written to .pfx-password)"
Write-Host ""
Write-Host "To TRUST this signature on this machine, run (as Administrator):"
Write-Host "  Import-Certificate -FilePath `"$cerPath`" -CertStoreLocation Cert:\LocalMachine\Root"
Write-Host "  Import-Certificate -FilePath `"$cerPath`" -CertStoreLocation Cert:\LocalMachine\TrustedPublisher"
