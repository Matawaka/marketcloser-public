param(
  [ValidatePattern('^\d+\.\d+\.\d+$')]
  [string]$Version = "0.6.1",
  [ValidatePattern('^\d{8}$')]
  [string]$ReleaseDate = "20260905"
)

$ErrorActionPreference = "Stop"
$pilotRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$distRoot = Join-Path $pilotRoot "dist"
$archiveName = "MarketCloser-PWA-$Version-$ReleaseDate.zip"
$archivePath = Join-Path $distRoot $archiveName
$manifestPath = Join-Path $pilotRoot "release-manifest.json"
$stageRoot = Join-Path $distRoot ".release-stage-$Version-$ReleaseDate"
$pilotGitPath = $pilotRoot.Replace("\", "/")

# Only this build's generated staging directory may be removed recursively.
$resolvedDistRoot = [System.IO.Path]::GetFullPath($distRoot)
$resolvedStageRoot = [System.IO.Path]::GetFullPath($stageRoot)
if ([System.IO.Path]::GetDirectoryName($resolvedStageRoot) -ne $resolvedDistRoot -or
    [System.IO.Path]::GetFileName($resolvedStageRoot) -ne ".release-stage-$Version-$ReleaseDate") {
  throw "Release staging path is outside the expected dist directory."
}
if ((Test-Path -LiteralPath $stageRoot) -and
    ((Get-Item -LiteralPath $stageRoot -Force).Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
  throw "Refusing to remove a reparse-point staging directory."
}

$sourceCommitSha = (& git -c "safe.directory=$pilotGitPath" -C $pilotRoot rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or -not $sourceCommitSha) {
  throw "Cannot resolve the source commit."
}
$workingTreeDirty = @(& git -c "safe.directory=$pilotGitPath" -C $pilotRoot status --porcelain).Count -gt 0
$lastPublishedCommitSha = (& git -c "safe.directory=$pilotGitPath" -C $pilotRoot rev-parse refs/remotes/origin/main).Trim()
if ($LASTEXITCODE -ne 0 -or -not $lastPublishedCommitSha) {
  $lastPublishedCommitSha = $sourceCommitSha
}

$releaseFiles = @(
  "index.html",
  "legal.html",
  "styles.css",
  "decision-core.js",
  "adaptation-core.js",
  "terminology-core.js",
  "review-workflow-core.js",
  "project-core.js",
  "project-core-adapter.js",
  "project-core.json",
  "yandex-direct-core.js",
  "yandex-direct-adapter.js",
  "serverless/yandex-direct-reports-worker.mjs",
  "serverless/README.ru.md",
  "server.mjs",
  "package.json",
  "app.js",
  "pilot-shell.js",
  "manifest.webmanifest",
  "sw.js",
  "icon.svg",
  "audit.schema.json",
  "demo-case.json",
  "test-decision-core.js",
  "test-review-workflow.js",
  "test-project-core.js",
  "test-yandex-direct-core.js",
  "test-yandex-direct-worker.mjs",
  "test-server.mjs",
  "test-terminology.js",
  "manifest.json",
  "LICENSE.md",
  "NOTICE.md",
  "SECURITY.md",
  "README.md",
  "TERMINOLOGY.ru.md",
  "PROJECT_CORE.ru.md",
  "CORE_UPGRADE-1.1.0.ru.md",
  "GOOGLE_PLAY_READINESS-0.6.0.ru.md",
  "ANDROID_STORE_PREPARATION-0.6.1.ru.md",
  "REPOSITORY_PUBLICATION.ru.md",
  "UX_AUDIT-0.5.2.ru.md",
  "AUDIT.ru.md",
  "INSTALL.ru.md",
  "HOSTING_DECISION.ru.md",
  "TIMEWEB_STATELESS_MIGRATION.ru.md",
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
  distribution = "pwa-stateless-node-zip"
  releaseStatus = "limited-public-stateless-pilot-pending-yandex-verification-and-direct-approval"
  publicStoreReleaseBlocked = $true
  unresolvedReleaseRequirements = @(
    "Complete the human Yandex account verification and obtain approval for Direct API access.",
    "Verify that hosting logs exclude Authorization and Client-Login headers.",
    "Provide a non-public privacy contact for pilot users outside the Russian Federation.",
    "Choose the permanent Android package name and create an API 36 Android App Bundle.",
    "Complete any account-specific 12-tester/14-day closed test, store declarations and legal review for the final signed binary."
  )
  installTargets = @(
    "iPhone Safari / Add to Home Screen",
    "macOS Safari / Add to Dock",
    "macOS Chrome / Install PWA"
  )
  deploymentRequirement = "Deploy as Node.js 22 backend with npm start, /healthz, a fixed APP_ORIGIN and the fail-closed YANDEX_DIRECT_PROXY_ENABLED switch."
  nativePackage = $false
  appleCodeSigned = $false
  externalIntegrationsEnabled = $false
  integrationCapability = "Read-only Yandex Direct Reports client plus bounded stateless Node.js route included; live route stays disabled until explicit environment configuration."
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
    visibility = "public-release-mirror"
    repositoryName = "marketcloser-public"
    repositoryUrl = "https://github.com/Matawaka/marketcloser-public"
    publicDisclosureAuthorized = $true
    disclosureScope = "Reviewed MarketCloser 0.6.1 source successor; excludes ignored local audit files, secrets and user data."
    workingRepository = [ordered]@{
      name = "marketcloser"
      url = "https://github.com/Matawaka/marketcloser"
      visibility = "private"
      visibilityChangeAuthorized = $false
    }
    sourceCommitSha = $sourceCommitSha
    sourceCommitIsExactSnapshot = -not $workingTreeDirty
    workingTreeIncluded = $workingTreeDirty
    snapshotIntegritySource = "per-file SHA-256 records in this manifest"
    receiptUrl = if ($workingTreeDirty) { $null } else { "https://github.com/Matawaka/marketcloser-public/commit/$sourceCommitSha" }
    lastPublishedCommitSha = $lastPublishedCommitSha
  }
  hosting = [ordered]@{
    provider = "Timeweb Cloud App Platform"
    mode = "candidate for stateless Node.js 22 backend; deployment not yet verified"
    applicationId = $null
    domainType = "technical HTTPS domain"
    deploymentUrl = $null
    receiptRecorded = $false
    priorDeployment = [ordered]@{
      applicationId = 243693
      appVersion = "0.5.1"
      deploymentUrl = "https://matawaka-marketcloser-public-3620.twc1.net/"
      relation = "historical deployment; not evidence that this release is live"
    }
    legacyStaticDeployment = [ordered]@{
      applicationId = 243327
      deploymentUrl = "https://matawaka-marketcloser-public-34a3.twc1.net/"
      observedStatus = "paused"
      observedOn = "2026-09-05"
      usableRollbackVerified = $false
    }
  }
  privacyNoticeVersion = "2026-09-05.v6"
  projectCore = [ordered]@{
    version = "1.1.0"
    digest = "b99b145b22eca75dc7d8079d53c7cfe9e7e1c6f6eb4165fc5b93976dff35d418"
    materialChangeRequiresSuccessor = $true
  }
  hashAlgorithm = "SHA-256"
  hashScope = "Source files before ZIP creation; this manifest is excluded to avoid a self-reference."
  files = @($fileRecords)
  authority = [ordered]@{
    packageGrantsExternalAction = $false
    publicGitHubRepositoryCreationAuthorized = $true
    privateGitHubRepositoryCreationAuthorized = $true
    newRepositoryPublicDisclosureAuthorized = $false
    existingPublicReleaseMirrorUpdateAuthorized = $true
    limitedTimewebTechnicalDeploymentAuthorized = $true
    timewebStatelessMigrationAuthorized = $true
    paidDomainPurchaseAuthorized = $false
    automaticDeploymentAuthorized = $false
    directApiConnectorImplementationAuthorized = $true
    directOAuthApplicationRegistrationAuthorized = $true
    directUserTokenIssuanceAuthorized = $false
    directApiConnectionAuthorized = $false
    reviewPublicationAuthorized = $false
    continuityCheckpointAuthorizesExternalAction = $false
    userMustReviewAuditBeforeSharing = $true
    userMustConfirmAuthorityToShare = $true
  }
}

$releaseManifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $manifestPath -Encoding utf8

if (Test-Path -LiteralPath $stageRoot) {
  Remove-Item -LiteralPath $stageRoot -Recurse -Force
}
New-Item -ItemType Directory -Path $stageRoot -Force | Out-Null

foreach ($relativePath in $releaseFiles) {
  $sourcePath = Join-Path $pilotRoot $relativePath
  $destinationPath = Join-Path $stageRoot $relativePath
  $destinationDirectory = Split-Path -Parent $destinationPath
  New-Item -ItemType Directory -Path $destinationDirectory -Force | Out-Null
  Copy-Item -LiteralPath $sourcePath -Destination $destinationPath -Force
}
Copy-Item -LiteralPath $manifestPath -Destination (Join-Path $stageRoot "release-manifest.json") -Force

Compress-Archive -Path (Join-Path $stageRoot "*") -DestinationPath $archivePath -CompressionLevel Optimal -Force
Remove-Item -LiteralPath $stageRoot -Recurse -Force

$archiveHash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
"$archiveHash  $archiveName" | Set-Content -LiteralPath "$archivePath.sha256" -Encoding ascii

Write-Output $archivePath
Write-Output $archiveHash
