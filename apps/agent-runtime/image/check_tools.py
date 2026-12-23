import subprocess
import sys
import tomllib

NOT_LOCKED = "git holds no checksum of its Python packages yet: its dependency lock is too large for one change. Its checks run in CI."
LEFT_OUT = {
    "k3d": "It needs a Docker daemon, and the agent sandbox has none.",
    "semgrep": NOT_LOCKED,
    "pipx:ansible-core": NOT_LOCKED,
    "pipx:ansible-lint": NOT_LOCKED,
}
COMMANDS = {
    "node": ["node", "--version"],
    "npm": ["npm", "--version"],
    "kubectl": ["kubectl", "version", "--client"],
    "helm": ["helm", "version"],
    "yq": ["yq", "--version"],
    "sops": ["sops", "--disable-version-check", "--version"],
    "age": ["age", "--version"],
    "mkcert": ["mkcert", "-version"],
    "opentofu": ["tofu", "--version"],
    "opa": ["opa", "version"],
    "gator": ["gator", "--version"],
    "cosign": ["cosign", "version"],
    "crane": ["crane", "version"],
    "promtool": ["promtool", "--version"],
    "trufflehog": ["trufflehog", "--version"],
    "osv-scanner": ["osv-scanner", "--version"],
    "syft": ["syft", "--version"],
    "grype": ["grype", "--version"],
    "actionlint": ["actionlint", "-version"],
    "zizmor": ["zizmor", "--version"],
    "ast-grep": ["ast-grep", "--version"],
    "hadolint": ["hadolint", "--version"],
    "gradle": ["gradle", "--version"],
    "npm:squawk-cli": ["squawk", "--version"],
    "github:theseus-rs/postgresql-binaries": ["postgres", "--version"],
    "github:open-telemetry/weaver": ["weaver", "--version"],
    "java": ["java", "-version"],
}


def quietly(command):
    return subprocess.run(command, capture_output=True, timeout=300).returncode


def broken(listed, run=quietly):
    return [
        "%s %s" % (name, version)
        for name, wanted in listed.items()
        for version in (wanted if isinstance(wanted, list) else [wanted])
        if run(["mise", "exec", "--no-deps", "%s@%s" % (name, version), "--", *COMMANDS[name]]) != 0
    ]


def main():
    with open(sys.argv[1], "rb") as file:
        listed = tomllib.load(file)["tools"]
    failed = broken(listed)
    if failed:
        sys.exit(
            "These listed tools do not run in the image: %s. Run `mise exec <tool>@<version> -- <tool> --version` in "
            "the image to see why, then build it again." % ", ".join(failed)
        )
    print("Each of the %d listed tools runs." % len(listed))


if __name__ == "__main__":
    main()
