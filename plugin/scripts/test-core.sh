#!/usr/bin/env bash
set -euo pipefail
plugin_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
core_binary="$(mktemp /tmp/bmair-protocol.XXXXXX)"
trap 'rm -f -- "$core_binary"' EXIT
g++ -std=c++17 -Wall -Wextra -Werror -I "$plugin_dir/src" "$plugin_dir/tests/protocol_test.cpp" -o "$core_binary"
"$core_binary"
