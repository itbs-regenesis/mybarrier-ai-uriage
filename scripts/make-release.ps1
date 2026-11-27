# Builds the release archive for the server from a committed, annotated tag (docs/DEPLOY.md section 2).
#
#   powershell -ExecutionPolicy Bypass -File scripts\make-release.ps1 -Tag v1.0.0-event
#
# The archive comes from `git archive`, so it holds only files committed at that tag: never .env, secrets,
# node_modules, .next, test results, eval photos, backups, or any untracked file. The script checks the
# contents, prints the size and the SHA-256, and writes a .sha256 file next to the archive for
# `sha256sum -c` on the server. It changes nothing in the repository and contacts no server.
param(
  [Parameter(Mandatory = $true)][string]$Tag,
  [string]$OutDir = 'releases'
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

git rev-parse --verify --quiet "refs/tags/$Tag" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Tag $Tag does not exist. Create it first: git tag -a $Tag -m ""...""" }

New-Item -ItemType Directory -Force $OutDir | Out-Null
$name = "skinbarrier-$Tag.tar.gz"
$archive = Join-Path $OutDir $name
git archive --format=tar.gz -o $archive $Tag
if ($LASTEXITCODE -ne 0) { throw 'git archive failed' }

# Content check: forbidden files absent, required files present.
$list = tar -tzf $archive
$forbidden = $list | Where-Object { $_ -match '(^|/)\.env($|\.)' -and $_ -notmatch '\.env\.example$' -or $_ -match '^(node_modules|\.next|test-results|backups|secrets)/' }
if ($forbidden) { throw "Archive contains forbidden files: $($forbidden -join ', ')" }
$required = @(
  'docker-compose.yml',
  'docker/compose.traefik.yml',
  'Dockerfile',
  '.env.example',
  'db/init/',
  'prompts/',
  'public/vendor/mediapipe/face_landmarker.task',
  'docker/ops/backup-loop.sh',
  'docker/ops/restore.sh'
)
foreach ($r in $required) {
  if (-not ($list | Where-Object { $_ -eq $r -or $_.StartsWith($r) })) { throw "Archive is missing $r" }
}

$hash = (Get-FileHash -Algorithm SHA256 $archive).Hash.ToLower()
# sha256sum format: "<hash>  <file name>", LF line ending, no BOM.
[System.IO.File]::WriteAllText((Join-Path (Resolve-Path $OutDir) "$name.sha256"), "$hash  $name`n")
$size = (Get-Item $archive).Length
'Archive : {0}' -f (Resolve-Path $archive)
'Files   : {0}' -f $list.Count
'Size    : {0:N1} MB ({1} bytes)' -f ($size / 1MB), $size
'SHA-256 : {0}' -f $hash
'Checks  : no .env, node_modules, .next, test results, backups or secrets; required files present'
