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
$root = (Git-Checked rev-parse --show-toplevel).Trim()
Set-Location $root
$branch = (Git-Checked branch --show-current).Trim()
$expected = '1-define-the-initial-dataset-shortlist-data-contracts-and-exploration-plan'
if ($branch -ne $expected) { throw "Unexpected branch: $branch. Review before publishing." }
if (Git-Checked diff --cached --name-only) { throw 'Index already contains staged changes. Review them first.' }
if (-not (Test-Path 'AGENTS.md')) { throw 'AGENTS.md not found; verify repository root.' }
$base = 'data-acquisition/research/local/initiative02'
$dest = 'data-acquisition/research/shared/initiative02'
if (-not (Test-Path $dest)) {
    & python (Join-Path $PSScriptRoot 'prepare_delivery.py') --base $base --output $dest
    if ($LASTEXITCODE -ne 0) { throw 'Delivery preparation failed. No Git staging performed.' }
} else {
    Write-Host "Existing delivery: $dest. Checking integrity without overwriting."
}
$manifestFile = Join-Path $dest 'DELIVERY_MANIFEST.json'
if (-not (Test-Path $manifestFile)) { throw 'Delivery manifest missing; incomplete preparation.' }
$parsedManifest = Get-Content $manifestFile -Raw -Encoding UTF8 | ConvertFrom-Json
$manifest = @($parsedManifest)

Write-Host "Manifest entries: $($manifest.Count)"
$validation = Get-Content (Join-Path $dest 'DELIVERY_VALIDATION.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($validation.status -ne 'candidate_structural_audit_only' -or @($validation.datasets).Count -ne 10 -or $validation.publication_allowed -ne $false) { throw 'Unexpected delivery validation status.' }
$files = @(Get-ChildItem $dest -Recurse -File -Force)
$destFull = (Resolve-Path $dest).Path
$declared = @{}
foreach ($entry in $manifest) {
    if ($entry.path -match '(^/|\\|(^|/)\.\.(/|$)|:)') { throw "Invalid manifest path: $($entry.path)" }
    if ($declared.ContainsKey([string]$entry.path)) { throw "Duplicate manifest path: $($entry.path)" }
    $declared[[string]$entry.path] = $entry
}
if ($files.Count -ne ($declared.Count + 1)) { throw 'Unexpected files or missing files in delivery.' }
foreach ($f in $files) {
    $relDest = $f.FullName.Substring($destFull.Length + 1).Replace('\','/')
    if ($relDest -ne 'DELIVERY_MANIFEST.json') {
        if (-not $declared.ContainsKey($relDest)) { throw "Unlisted delivery file: $relDest" }
        $entry = $declared[$relDest]
        $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $f.FullName).Hash.ToLowerInvariant()
        if ($hash -ne $entry.sha256 -or $f.Length -ne $entry.bytes) { throw "Delivery hash/size mismatch: $relDest" }
    }
    # Do not stage ignored artifacts or bypass repository policy.
    $relative = "$dest/$relDest"
    & git check-ignore -q -- $relative
    if ($LASTEXITCODE -eq 0) { throw "Ignored delivery file: $relative. Review .gitignore and team policy; no force-add." }
    if ($LASTEXITCODE -ne 1) { throw "git check-ignore failed: $relative" }
    if ($f.Length -gt 50MB) { throw "Large Git file: $relative. Use approved artifact storage." }
}
Git-Checked status --short
if (-not $Publish) {
    Write-Host "Prepared and verified $dest. Nothing staged, committed or pushed."
    Write-Host 'Review DELIVERY_VALIDATION.json, sources/redistribution rights, scripts and repository policies, then rerun with -Publish.'
    return
}
# Refuse to push existing divergent or unpublished commits implicitly.
Git-Checked fetch origin
$remote = "origin/$branch"
Git-Checked rev-parse --verify $remote | Out-Null
$counts = ((Git-Checked rev-list --left-right --count "$remote...HEAD").Trim() -split '\s+')
if ([int]$counts[0] -ne 0 -or [int]$counts[1] -ne 0) { throw "Branch differs from $remote (behind=$($counts[0]), ahead=$($counts[1])). Review Git history before publishing." }
Git-Checked add -- $dest
Git-Checked diff --cached --stat
Git-Checked diff --cached --check
$staged = @(Git-Checked diff --cached --name-only)
if ($staged.Count -eq 0) { throw 'No staged files.' }
foreach ($path in $staged) {
    if (-not $path.StartsWith("$dest/")) { throw "Unexpected staged path: $path" }
}
Git-Checked commit -m 'docs(data-acquisition): close initiative02 candidate acquisition and contracts'
Git-Checked push -u origin $branch
Git-Checked status --short
