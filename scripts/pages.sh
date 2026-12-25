#!/bin/sh
# Builds the public version and puts it on the gh-pages branch, which GitHub Pages serves. Run from the project folder.
set -e
npx vite build --mode public --outDir dist-public
sed -i 's/<meta name="claude:search" content=/<meta name="description" content=/' dist-public/index.html
touch dist-public/.nojekyll
cd dist-public
rm -rf .git; git init -q -b gh-pages; git add -A
git -c user.name=claude -c user.email=noreply@anthropic.com commit -qm "Site"
git push -q -f "$(git -C .. remote get-url origin)" gh-pages
rm -rf .git
