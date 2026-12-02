pinned() {
  command -v mise >/dev/null 2>&1 || {
    echo "git hook: mise is not installed; install it from https://mise.jdx.dev and run 'mise install'" >&2
    exit 1
  }
  mise exec -- "$@"
}
