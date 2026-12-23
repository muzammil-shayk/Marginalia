#!/bin/bash
# The Mac half of a release, run on the Mac itself; release.yml builds Windows and publishes.
#
#   scripts/mac-release.sh test              unit and end-to-end tests, no visible windows
#   scripts/mac-release.sh build             Mac files for both repos (remotes origin and upstream)
#   scripts/mac-release.sh upload notes.md   into a DRAFT release vX on both; then push the tag
#
# test and build work on HEAD in a temporary worktree: uncommitted changes are not included and
# the main tree (its dist/ may be open in a running app) is not touched.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HEAD_SHA="$(git -C "$ROOT" rev-parse HEAD)"
VERSION="$(git -C "$ROOT" show HEAD:package.json | node -p "JSON.parse(require('fs').readFileSync(0)).version")"
TAG="v$VERSION"
OUT="${TMPDIR:-/tmp}"
OUT="${OUT%/}/marginalia-mac-$TAG"
WORK=""

die() { echo "mac-release: $*" >&2; exit 1; }
slug() { git -C "$ROOT" remote get-url "$1" | sed -E 's#.*github\.com[:/]##; s#\.git$##'; }

cleanup() {
  [ -n "$WORK" ] || return 0
  cd "$ROOT"
  git worktree remove --force "$WORK/src" 2>/dev/null || true
  rm -rf "$WORK"
  git worktree prune
}
trap cleanup EXIT

prepare() {
  WORK="$(mktemp -d "${TMPDIR:-/tmp}/marginalia-work.XXXXXX")"
  WORK="$(cd "$WORK" && pwd -P)"
  git -C "$ROOT" worktree add -q --detach "$WORK/src" "$HEAD_SHA"
  cp -Rc "$ROOT/node_modules" "$WORK/src/node_modules"
  cd "$WORK/src"
  # One Mac installs only its own chip's canvas binary; each app needs its own.
  local v
  v="$(node -p "require('@napi-rs/canvas/package.json').version")"
  npm install --no-save --force "@napi-rs/canvas-darwin-arm64@$v" "@napi-rs/canvas-darwin-x64@$v"
  npm run build
}

one_e2e() {
  local log="$WORK/$1.log" profile="$WORK/profile-$1" start=$SECONDS status=0
  node_modules/.bin/electron -r "$WORK/hide.cjs" --user-data-dir="$profile" "scripts/$1" >"$log" 2>&1 || status=$?
  rm -rf "$profile"
  echo "$1: exit $status, $(grep -c '^PASS' "$log") passed, $(grep -c '^FAIL' "$log") failed, $((SECONDS - start)) s"
  [ "$status" = 0 ] && return 0
  grep -E '^FAIL|e2e failed' "$log" || tail -20 "$log"
  return 1
}

run_tests() {
  prepare
  npm test
  # Keeps each test's Electron out of the Dock and from taking focus.
  echo "const { app } = require('electron'); if (app) app.setActivationPolicy('accessory');" >"$WORK/hide.cjs"
  # The list is run-e2e.cjs's own. first-run opens a visible window, so only GitHub runs it.
  local suites
  suites="$(grep -oE "'e2e-[a-z-]+\.cjs'" scripts/run-e2e.cjs | tr -d "'" | grep -v first-run)"
  export WORK
  export -f one_e2e
  echo "$suites" | xargs -P 3 -n 1 bash -c 'one_e2e "$1"' _ || die "end-to-end tests failed"
  echo "All tests passed for $HEAD_SHA"
}

# $1 = owner/repo, $2 = that build's output folder, $3 = app folder, $4 = chip
check_app() {
  local app="$2/$3/Marginalia.app" res
  res="$app/Contents/Resources"
  ls "$res/app.asar.unpacked/node_modules/@napi-rs/canvas-darwin-$4/"*.node >/dev/null || die "$4: no canvas binary"
  grep -qx "owner: ${1%/*}" "$res/app-update.yml" || die "$4: app-update.yml does not name owner ${1%/*}"
  grep -qx "repo: ${1#*/}" "$res/app-update.yml" || die "$4: app-update.yml does not name repo ${1#*/}"
  [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist")" = "$VERSION" ] ||
    die "$4: app version is not $VERSION"
  echo "OK $1 $4: canvas binary, app-update.yml, version $VERSION"
}

build() {
  prepare
  rm -rf "$OUT"
  mkdir -p "$OUT"
  local remote repo dir f
  for remote in origin upstream; do
    repo="$(slug "$remote")"
    dir="$WORK/release-$remote"
    CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac --publish never \
      -c.directories.output="$dir" -c.publish.provider=github -c.publish.releaseType=draft \
      -c.publish.owner="${repo%/*}" -c.publish.repo="${repo#*/}"
    check_app "$repo" "$dir" mac-arm64 arm64
    check_app "$repo" "$dir" mac x64
    grep -qx "version: $VERSION" "$dir/latest-mac.yml" || die "latest-mac.yml is not for $VERSION"
    for f in $(sed -n 's/^ *- url: //p' "$dir/latest-mac.yml"); do
      [ -f "$dir/$f" ] || die "latest-mac.yml names $f, which was not built"
    done
    mkdir "$OUT/$remote"
    mv "$dir/"*.dmg "$dir/"*.zip "$dir/latest-mac.yml" "$OUT/$remote/"
    rm -rf "$dir"
  done
  # Written last: upload refuses a build that did not get this far.
  echo "$HEAD_SHA" >"$OUT/commit"
  echo "Mac files for $TAG are in $OUT"
}

# Prints true (draft), false (live) or none.
release_state() {
  local answer
  if answer="$(gh release view "$TAG" -R "$1" --json isDraft --jq .isDraft 2>&1)"; then
    echo "$answer"
  elif [ "$answer" = "release not found" ]; then
    echo none
  else
    die "$1: $answer"
  fi
}

upload() {
  [ -s "${1:-}" ] || die "usage: mac-release.sh upload <notes.md>"
  local notes remote repo state previous body
  notes="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
  [ "$(cat "$OUT/commit" 2>/dev/null)" = "$HEAD_SHA" ] || die "no build of HEAD in $OUT; run build first"
  # Outside a git folder, gh does not object to a local tag that is not pushed yet.
  cd "$OUT"
  # Both repos are looked at before either is changed.
  for remote in origin upstream; do
    state="$(release_state "$(slug "$remote")")"
    [ "$state" != false ] || die "$TAG is already live on $(slug "$remote")"
  done
  for remote in origin upstream; do
    repo="$(slug "$remote")"
    state="$(release_state "$repo")"
    previous="$(gh release view -R "$repo" --json tagName --jq .tagName)"
    body="$OUT/notes-$remote.md"
    { cat "$notes"; printf '\n\n**Full Changelog**: https://github.com/%s/compare/%s...%s\n' "$repo" "$previous" "$TAG"; } >"$body"
    if [ "$state" = none ]; then
      gh release create "$TAG" -R "$repo" --draft --title "$TAG" --notes-file "$body" "$OUT/$remote/"*
    else
      gh release upload "$TAG" -R "$repo" --clobber "$OUT/$remote/"*
      gh release edit "$TAG" -R "$repo" --title "$TAG" --notes-file "$body"
    fi
    echo "Draft $TAG on $repo holds the Mac files"
  done
}

case "${1:-}" in
  test) run_tests ;;
  build) build ;;
  upload) upload "${2:-}" ;;
  *) die "usage: mac-release.sh test | build | upload <notes.md>" ;;
esac
