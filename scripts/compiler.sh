#!/usr/bin/env bash
set -euo pipefail
: "${ATTO_SOURCE_DIR:?set ATTO_SOURCE_DIR to the pinned compiler checkout}"
source_dir="$(cd "$ATTO_SOURCE_DIR" && pwd -P)"
exec java --enable-native-access=ALL-UNNAMED -Dpolyglot.engine.WarnInterpreterOnly=false \
  -cp "$source_dir/target/classes:$(cat "$source_dir/target/classpath.txt")" dev.oreslang.launcher.OresMain "$@"
