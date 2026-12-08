param(
    [switch]$Publish,
    [string]$Repo = (Get-Location).Path
)
$ErrorActionPreference = 'Stop'
Set-Location $Repo
function Git-Checked {
    param([Parameter(ValueFromRemainingArguments=$true)][string[]]$GitArgs)
    & git @GitArgs
    if ($LASTEXITCODE -ne 0) { throw "git $($GitArgs -join ' ') failed ($LASTEXITCODE)" }
}
function Python-Checked {
    param([Parameter(ValueFromRemainingArguments=$true)][string[]]$PythonArgs)
    & python @PythonArgs
    if ($LASTEXITCODE -ne 0) { throw "Python validation failed ($LASTEXITCODE). See the error above." }
}
$root = (Git-Checked rev-parse --show-toplevel).Trim()
Set-Location $root
$branch = (Git-Checked branch --show-current).Trim()
$expected = '3-implement-source-acquisition-and-validated-lakehouse-publication'
if ($branch -ne $expected) { throw "Unexpected branch: $branch. No branch switch performed." }
if (Git-Checked diff --cached --name-only) { throw 'Index contains staged changes. Review them first.' }
if (-not (Test-Path 'AGENTS.md')) { throw 'AGENTS.md missing; review repository policy before continuing.' }
$base = 'data-acquisition/research/local/initiative03'
$previous = 'data-acquisition/research/local/initiative02'
$dest = 'data-acquisition/research/shared/initiative03'
$builder = Join-Path $PSScriptRoot 'prepare_delivery.py'
if (-not (Test-Path $dest)) {
    Python-Checked $builder --base $base --previous $previous --output $dest
} else {
    Write-Host "Existing delivery: $dest. Verifying, never overwriting."
}
Python-Checked $builder --output $dest --verify
$validation = Get-Content (Join-Path $dest 'DELIVERY_VALIDATION.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($validation.status -ne 'candidate_structural_audit_only' -or $validation.economic_rows -ne 3097 -or $validation.publication_allowed -ne $false) { throw 'Unexpected candidate delivery validation.' }
$destFull = (Resolve-Path $dest).Path
foreach ($f in @(Get-ChildItem $dest -Recurse -File -Force)) {
    $relative = "$dest/" + $f.FullName.Substring($destFull.Length + 1).Replace('\','/')
    & git check-ignore -q -- $relative
    if ($LASTEXITCODE -eq 0) { throw "Ignored delivery file: $relative. No force-add." }
    if ($LASTEXITCODE -ne 1) { throw "git check-ignore failed: $relative" }
    if ($f.Length -gt 50MB) { throw "File exceeds 50 MB: $relative" }
}
Git-Checked status --short
if (-not $Publish) {
    Write-Host 'Prepared and verified. Nothing staged, committed or pushed.'
    Write-Host 'Review AGENTS.md, DELIVERY_VALIDATION.json, reports/DELIVERY_CORRECTIONS.csv and source redistribution rights before using -Publish.'
    return
}
# -Publish explicitly authorizes the research snapshot, not Silver/Gold or production approval.
Git-Checked fetch origin
$remote = "origin/$branch"
Git-Checked rev-parse --verify $remote | Out-Null
$counts = ((Git-Checked rev-list --left-right --count "$remote...HEAD").Trim() -split '\s+')
if ([int]$counts[0] -ne 0 -or [int]$counts[1] -ne 0) { throw "Local and remote branches differ (behind=$($counts[0]), ahead=$($counts[1])). Review; no merge or force push." }
try {
    Git-Checked add -- $dest
    $staged = @(Git-Checked diff --cached --name-only)
    if ($staged.Count -eq 0) { throw 'No new files to commit.' }
    foreach ($path in $staged) {
        if (-not $path.StartsWith("$dest/")) { throw "Unexpected staged path: $path" }
    }
    Python-Checked $builder --output $dest --verify --staged
    Git-Checked diff --cached --check
    Git-Checked diff --cached --stat
} catch {
    & git restore --staged -- $dest
    throw
}
Git-Checked commit -m 'docs(data-acquisition): deliver initiative03 historical complements and draft contracts'
# If push fails, preserve commit and inspect remote state manually; no automatic reset.
Git-Checked push -u origin $branch
Git-Checked status --short
Git-Checked log -1 --oneline
Git-Checked fetch origin
Git-Checked rev-list --left-right --count 'HEAD...@{upstream}'
