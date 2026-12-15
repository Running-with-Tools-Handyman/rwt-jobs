#!/usr/bin/env sh
# Puts the report's fonts where Chrome finds them. Run once on a machine that builds reports.
# The fonts are Barlow, under the SIL Open Font License (fonts/OFL.txt). They were converted from the
# web-font files, with the family names regrouped so that each weight is picked by number.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
dest="${HOME}/.fonts/site-report"
mkdir -p "$dest"
cp "$here"/fonts/*.ttf "$dest"/
fc-cache -f
echo "report fonts installed"
