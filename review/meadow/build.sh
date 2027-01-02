set -eu
cd "$(dirname "$0")"
site=/workspace/shared/F0/story2
../../node_modules/.bin/vite build --base=./ --outDir=/dev/shm/story --emptyOutDir
mkdir -p "$site"
cp -r /dev/shm/story/. "$site"
cp ../../public/hero/{logo.png,field.webp,mStack.webp,mMark.webp,mGlide.webp,1.woff,2.woff,4.woff,5.woff} "$site/"
cp ../../src/ui/jobsNavigation.css ../account/ui.css "$site/"
for item in evidence/*; do target="$site/${item##*/}"; if ! [ "$item" -ef "$target" ]; then cp "$item" "$target"; fi; done
mkdir -p "$site/jobs"
sed 's|\./|/story2/|g' "$site/index.html" > "$site/jobs/index.html"
