#!/usr/bin/env bash
set -euo pipefail
plugin_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
mock_binary="$(mktemp /tmp/bmair-renderer-mock.XXXXXX)"
trap 'rm -f -- "$mock_binary"' EXIT
g++ -std=c++17 -Wall -Wextra -Werror -I "$plugin_dir/tests/fake-sdk" -I "$plugin_dir/src" "$plugin_dir/tests/renderer_test.cpp" -ldl -pthread -o "$mock_binary"
"$mock_binary"
