$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path

$requiredFiles = @(
    (Join-Path $root 'css/story-motion.css'),
    (Join-Path $root 'js/public/story-motion.js')
)

foreach ($file in $requiredFiles) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
        throw "Required patch file not found: $file. Extract the patch ZIP into the project root first."
    }
}

$pages = @(
    @{ Path = 'index.html'; Css = 'css/story-motion.css'; Js = 'js/public/story-motion.js' },
    @{ Path = 'pages/portfolio.html'; Css = '../css/story-motion.css'; Js = '../js/public/story-motion.js' },
    @{ Path = 'pages/films.html'; Css = '../css/story-motion.css'; Js = '../js/public/story-motion.js' },
    @{ Path = 'pages/about.html'; Css = '../css/story-motion.css'; Js = '../js/public/story-motion.js' },
    @{ Path = 'pages/contact.html'; Css = '../css/story-motion.css'; Js = '../js/public/story-motion.js' },
    @{ Path = 'pages/stories.html'; Css = '../css/story-motion.css'; Js = '../js/public/story-motion.js' },
    @{ Path = 'pages/project.html'; Css = '../css/story-motion.css'; Js = '../js/public/story-motion.js' },
    @{ Path = 'pages/showreel.html'; Css = '../css/story-motion.css'; Js = '../js/public/story-motion.js' },
    @{ Path = 'pages/booking.html'; Css = '../css/story-motion.css'; Js = '../js/public/story-motion.js' },
    @{ Path = 'pages/client-guide.html'; Css = '../css/story-motion.css'; Js = '../js/public/story-motion.js' }
)

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$updated = 0
$skipped = 0

Write-Host "Installing ZIRIA editorial motion references in: $root" -ForegroundColor Cyan

foreach ($page in $pages) {
    $fullPath = Join-Path $root $page.Path

    if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
        Write-Host "SKIP (not found): $($page.Path)" -ForegroundColor Yellow
        $skipped++
        continue
    }

    $content = [System.IO.File]::ReadAllText($fullPath, [System.Text.Encoding]::UTF8)
    $changed = $false

    if ($content -notmatch 'story-motion\.css') {
        $headClose = $content.LastIndexOf('</head>', [System.StringComparison]::OrdinalIgnoreCase)
        if ($headClose -lt 0) {
            throw "Could not find </head> in $($page.Path)"
        }
        $cssTag = "    <link rel=`"stylesheet`" href=`"$($page.Css)`">`r`n"
        $content = $content.Insert($headClose, $cssTag)
        $changed = $true
    }

    if ($content -notmatch 'story-motion\.js') {
        $bodyClose = $content.LastIndexOf('</body>', [System.StringComparison]::OrdinalIgnoreCase)
        if ($bodyClose -lt 0) {
            throw "Could not find </body> in $($page.Path)"
        }
        $jsTag = "    <script src=`"$($page.Js)`"></script>`r`n"
        $content = $content.Insert($bodyClose, $jsTag)
        $changed = $true
    }

    if ($changed) {
        [System.IO.File]::WriteAllText($fullPath, $content, $utf8NoBom)
        Write-Host "UPDATED: $($page.Path)" -ForegroundColor Green
        $updated++
    }
    else {
        Write-Host "ALREADY INSTALLED: $($page.Path)" -ForegroundColor DarkGray
    }
}

Write-Host "`nComplete. Updated: $updated; missing pages skipped: $skipped." -ForegroundColor Cyan
Write-Host 'No existing page structure, Supabase code, or form logic was replaced.'
