param(
  [string]$Version = "0.3.2",
  [string]$ReleaseDate = "20260825"
)

$ErrorActionPreference = "Stop"
$pilotRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$distRoot = Join-Path $pilotRoot "dist"
$archiveName = "MarketCloser-PWA-$Version-$ReleaseDate.zip"
$archivePath = Join-Path $distRoot $archiveName
$manifestPath = Join-Path $pilotRoot "release-manifest.json"

$releaseFiles = @(
  "index.html",
  "legal.html",
  "styles.css",
  "decision-core.js",
  "adaptation-core.js",
  "review-workflow-core.js",
  "app.js",
  "pilot-shell.js",
  "manifest.webmanifest",
  "sw.js",
  "icon.svg",
  "audit.schema.json",
  "manifest.json",
  "LICENSE.md",
  "NOTICE.md",
  "SECURITY.md",
  "README.md",
  "AUDIT.ru.md",
  "INSTALL.ru.md",
  "HOSTING_DECISION.ru.md",
  "RELEASE_COMPLIANCE.ru.md",
  "README.ru.md"
)

$missing = @($releaseFiles | Where-Object { -not (Test-Path -LiteralPath (Join-Path $pilotRoot $_) -PathType Leaf) })
if ($missing.Count -gt 0) {
  throw "Release files are missing: $($missing -join ', ')"
}

New-Item -ItemType Directory -Path $distRoot -Force | Out-Null

$fileRecords = foreach ($relativePath in $releaseFiles) {
  $absolutePath = Join-Path $pilotRoot $relativePath
  $item = Get-Item -LiteralPath $absolutePath
  $hash = Get-FileHash -LiteralPath $absolutePath -Algorithm SHA256
  [ordered]@{
    path = $relativePath
    bytes = $item.Length
    sha256 = $hash.Hash.ToLowerInvariant()
  }
}

$releaseManifest = [ordered]@{
  documentType = "marketcloser.release-manifest"
  schemaVersion = "1.1"
  releaseId = "marketcloser-pwa-$Version-$ReleaseDate"
  version = $Version
  releaseDate = "$($ReleaseDate.Substring(0,4))-$($ReleaseDate.Substring(4,2))-$($ReleaseDate.Substring(6,2))"
  distribution = "serverless-pwa-static-zip"
  releaseStatus = "github-published-timeweb-receipt-pending"
  publicStoreReleaseBlocked = $true
  unresolvedReleaseRequirements = @(
    "Create the authorized Timeweb technical HTTPS URL and document hosting logs.",
    "Provide a non-public privacy contact for pilot users outside the Russian Federation.",
    "Complete store declarations and legal review for the final signed binary."
  )
  installTargets = @(
    "iPhone Safari / Add to Home Screen",
    "macOS Safari / Add to Dock",
    "macOS Chrome / Install PWA"
  )
  deploymentRequirement = "Extract all files to one directory on an HTTPS static origin with the documented security headers."
  nativePackage = $false
  appleCodeSigned = $false
  externalIntegrationsEnabled = $false
  automaticReviewPublication = $false
  automaticAuditTransmission = $false
  publisher = [ordered]@{
    type = "individual"
    legalName = "Кузнецов Дмитрий Олегович"
    marketContact = [ordered]@{
      territory = "RU"
      email = "norowohumaka@yandex.ru"
      public = $true
    }
  }
  audience = [ordered]@{
    language = "ru"
    territories = @("RU", "other countries")
    mode = "limited public pilot"
    geoRestrictionEnforced = $false
  }
  sourceControl = [ordered]@{
    visibility = "public"
    repositoryName = "marketcloser-public"
    repositoryUrl = "https://github.com/Matawaka/marketcloser-public"
    sourceCommitSha = "8b0514ccb6766329431b600d4a1c983b21d662c9"
    receiptUrl = "https://github.com/Matawaka/marketcloser-public/commit/8b0514ccb6766329431b600d4a1c983b21d662c9"
  }
  hosting = [ordered]@{
    provider = "Timeweb Cloud App Platform"
    mode = "static HTML/CSS/JS"
    domainType = "technical HTTPS domain"
    deploymentUrl = $null
    receiptRecorded = $false
  }
  privacyNoticeVersion = "2026-08-25.v3"
  hashAlgorithm = "SHA-256"
  hashScope = "Source files before ZIP creation; this manifest is excluded to avoid a self-reference."
  files = @($fileRecords)
  authority = [ordered]@{
    packageGrantsExternalAction = $false
    publicGitHubRepositoryCreationAuthorized = $true
    limitedTimewebTechnicalDeploymentAuthorized = $true
    paidDomainPurchaseAuthorized = $false
    automaticDeploymentAuthorized = $false
    directApiConnectionAuthorized = $false
    reviewPublicationAuthorized = $false
    userMustReviewAuditBeforeSharing = $true
    userMustConfirmAuthorityToShare = $true
  }
}

$releaseManifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $manifestPath -Encoding utf8

$pathsToArchive = @($releaseFiles | ForEach-Object { Join-Path $pilotRoot $_ }) + $manifestPath
Compress-Archive -LiteralPath $pathsToArchive -DestinationPath $archivePath -CompressionLevel Optimal -Force

$archiveHash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
"$archiveHash  $archiveName" | Set-Content -LiteralPath "$archivePath.sha256" -Encoding ascii

Write-Output $archivePath
Write-Output $archiveHash
