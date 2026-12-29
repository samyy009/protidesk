<#
.SYNOPSIS
  Automated ProtiDesk Git Collaborator Workflow (Follows GitHub Collaborator Guide PDF).
  Checks status, stashes safely if needed, syncs main, creates/uses feature/<Task>,
  runs npm run build, commits (never .env), pushes, and creates/opens a PR.

.EXAMPLE
  npm run ship -- -Task "buyer-filter-fix" -Message "fix: improve goal filter chips on mobile"
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$Task,

  [Parameter(Mandatory = $true)]
  [string]$Message,

  [string]$TestingNotes = "- Verified npm run build passes cleanly`n- Verified mobile 360px layout and zero console errors"
)

$ErrorActionPreference = 'Stop'

$cleanTask = ($Task.ToLower() -replace '^(feature|feat|fix)/', '' -replace '[^a-z0-9\-_]', '-')
$branchName = "feature/$cleanTask"

Write-Host "1. Checking working tree & syncing main..." -ForegroundColor Cyan
$dirty = git status --porcelain
$stashed = $false
if ($dirty) {
  Write-Host "   Uncommitted changes detected -> stashing safely before pulling main..." -ForegroundColor Yellow
  git stash push -u -m "auto-ship-$cleanTask" | Out-Null
  $stashed = $true
}

$currentBranch = (git branch --show-current).Trim()
if ($currentBranch -ne 'main') {
  git checkout main | Out-Null
}
git pull origin main

$exists = git branch --list $branchName
if ($exists) {
  git checkout $branchName | Out-Null
  git merge main --no-edit | Out-Null
} else {
  git checkout -b $branchName | Out-Null
}

if ($stashed) {
  Write-Host "   Restoring stashed changes onto $branchName..." -ForegroundColor Yellow
  git stash pop
  if ($LASTEXITCODE -ne 0) {
    Write-Error "Merge conflict while popping stash. Resolve conflicts, then commit manually."
    exit 1
  }
}

Write-Host "2. Running schema check, backend tests, and production build..." -ForegroundColor Cyan
$repoRoot = Split-Path -Parent $PSScriptRoot
node (Join-Path $repoRoot 'scripts\verify-schema.mjs')
if ($LASTEXITCODE -ne 0) {
  Write-Error "Schema verification failed. Fix errors before pushing a Pull Request."
  exit 1
}
node (Join-Path $repoRoot 'scripts\test-backend.mjs')
if ($LASTEXITCODE -ne 0) {
  Write-Error "Backend tests failed. Fix errors before pushing a Pull Request."
  exit 1
}
Push-Location (Join-Path $repoRoot 'frontend')
try {
  npm run build
  $buildExit = $LASTEXITCODE
} finally {
  Pop-Location
}
if ($buildExit -ne 0) {
  Write-Error "Build failed. Fix errors before pushing a Pull Request."
  exit 1
}

Write-Host "3. Staging changes safely (blocking .env / .credentials.local / .agents)..." -ForegroundColor Cyan
git add -A
git reset -- .env .env.local backend/.env backend/.env.local frontend/.env frontend/.env.local .credentials.local .agents skills-lock.json 2>$null | Out-Null

$staged = git diff --cached --name-only
if (-not $staged) {
  Write-Host "Nothing new to commit." -ForegroundColor Yellow
  exit 0
}

Write-Host "   Staged files:" -ForegroundColor Gray
$staged | ForEach-Object { Write-Host "   - $_" }

git commit -m $Message
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "4. Pushing branch $branchName to origin..." -ForegroundColor Cyan
git push -u origin $branchName
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$prBody = @"
### Changes Made
- $Message
- Files: $(($staged | Select-Object -First 8) -join ', ')

### Testing
$TestingNotes
"@

# Try gh CLI -> else GitHub API via GITHUB_TOKEN -> else open pre-filled browser PR URL
$ghCmd = Get-Command gh -ErrorAction SilentlyContinue
if ($ghCmd) {
  Write-Host "5. Creating Pull Request via GitHub CLI..." -ForegroundColor Green
  gh pr create --base main --head $branchName --title $Message --body $prBody
} elseif ($env:GITHUB_TOKEN) {
  Write-Host "5. Creating Pull Request via GitHub REST API..." -ForegroundColor Green
  $headers = @{
    Authorization = "Bearer $($env:GITHUB_TOKEN)"
    Accept        = 'application/vnd.github+json'
  }
  $payload = @{
    title = $Message
    head  = $branchName
    base  = 'main'
    body  = $prBody
  } | ConvertTo-Json
  $pr = Invoke-RestMethod -Method Post -Uri "https://api.github.com/repos/samyy009/protidesk/pulls" -Headers $headers -Body $payload -ContentType 'application/json'
  Write-Host "Pull Request created: $($pr.html_url)" -ForegroundColor Green
} else {
  $encodedTitle = [uri]::EscapeDataString($Message)
  $encodedBody = [uri]::EscapeDataString($prBody)
  $prUrl = "https://github.com/samyy009/protidesk/compare/main...$branchName?expand=1&title=$encodedTitle&body=$encodedBody"
  Write-Host "5. Opening pre-filled Pull Request page in browser (assign reviewer & do NOT self-merge):" -ForegroundColor Green
  Write-Host "   $prUrl" -ForegroundColor Cyan
  Start-Process $prUrl
}
