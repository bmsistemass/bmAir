#!/usr/bin/env bash
set -euo pipefail
plugin_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
model_test="$(mktemp /tmp/bmair-passenger-model-test.XXXXXX)"
trap 'rm -f -- "$model_test"' EXIT
g++ -std=c++17 -O2 -Wall -Wextra -Werror -I "$plugin_dir/src" "$plugin_dir/tests/passenger_model_test.cpp" -o "$model_test"
"$model_test"
if [[ $# -gt 0 ]]; then "$model_test" "$plugin_dir" "$1"; fi
