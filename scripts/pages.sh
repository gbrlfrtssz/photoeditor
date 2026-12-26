#!/bin/sh
# Builds the public version and puts it on the gh-pages branch, which GitHub Pages serves. Run from the project folder.
set -e
npx vite build --mode public --outDir dist-public
sed -i 's/<meta name="claude:search" content=/<meta name="description" content=/' dist-public/index.html
sed -i 's#<link rel="artifact-thumbnail" href="thumb.png">#<link rel="apple-touch-icon" href="icon.png"><meta name="apple-mobile-web-app-title" content="Afterframe"><meta property="og:title" content="Afterframe"><meta property="og:image" content="https://gbrlfrtssz.github.io/photoeditor/thumb.png"><meta name="twitter:card" content="summary_large_image">#' dist-public/index.html
touch dist-public/.nojekyll
cd dist-public
rm -rf .git; git init -q -b gh-pages; git add -A
git -c user.name=claude -c user.email=noreply@anthropic.com commit -qm "Site"
git push -q -f "$(git -C .. remote get-url origin)" gh-pages
rm -rf .git
