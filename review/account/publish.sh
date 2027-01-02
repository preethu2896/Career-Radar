#!/bin/bash
set -eu
cd "$(dirname "$0")"
dest=/workspace/shared/F0/account
mkdir -p "$dest"
cp ../../public/hero/{1.woff,2.woff,4.woff,5.woff,mGlide.webp,logo.png} ../../src/ui/jobsNavigation.css "$dest/"
cp *.html *.css *.js "$dest/"
cp captures/* "$dest/"
