#!/usr/bin/env python3
"""Run Timeline inside an isolated Guix shell built from manifest.scm.

Put this file in the project root (next to manifest.scm), then:

    ./guix_shell_run.py                         # local only: http://127.0.0.1:3000, no password
    ./guix_shell_run.py --port 8080 --host 0.0.0.0 \\
        --data-dir ~/timeline-data --password-file ~/timeline-password
    ./guix_shell_run.py --dev                   # Vite dev server with hot reload
    ./guix_shell_run.py --dry-run               # print the guix command instead of running it

The first run installs pnpm into .tools/ and the dependencies into node_modules/,
then builds the app; later runs reuse them.
"""

from __future__ import annotations

import argparse
import shlex
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parent
PNPM_VERSION = "10.34.9"
MIN_NODE_MAJOR = 26
DEFAULT_PORT = 3000
MAX_PORT = 65535
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}
# Where the password file appears inside the container; its host path stays private.
CONTAINER_PASSWORD_FILE = "/run/timeline/password"
GUIX_INSTALL_URL = "https://guix.gnu.org/manual/en/html_node/Installation.html"


@dataclass(frozen=True)
class Options:
    host: str
    port: int
    data_dir: Path
    password_file: Path | None
    dev: bool
    skip_build: bool


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run Timeline inside a Guix shell container (see manifest.scm).")
    parser.add_argument("--host", default="127.0.0.1", help="address to listen on (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"port to listen on (default: {DEFAULT_PORT})")
    parser.add_argument(
        "--data-dir",
        default=str(PROJECT_DIR / "data"),
        help="folder for the database, uploads, backups and session key (default: data/ in the project)",
    )
    parser.add_argument("--password-file", help="file containing the shared login password, on one line")
    parser.add_argument("--dev", action="store_true", help="run the Vite dev server instead of the production build")
    parser.add_argument("--skip-build", action="store_true", help="reuse the existing build/ instead of rebuilding")
    parser.add_argument("--dry-run", action="store_true", help="print the guix command and exit")
    return parser.parse_args(argv)


def check_options(args: argparse.Namespace) -> Options:
    """Validates arguments and resolves paths. Exits with a message that says how to fix a problem."""
    if not 1 <= args.port <= MAX_PORT:
        raise SystemExit(f"--port must be between 1 and {MAX_PORT}, got {args.port}.")
    password_file = Path(args.password_file).expanduser().resolve() if args.password_file else None
    if password_file and not password_file.is_file():
        raise SystemExit(f"Password file {password_file} does not exist. Create it with the password on one line.")
    if password_file is None and args.host not in LOOPBACK_HOSTS:
        raise SystemExit(
            f"Listening on {args.host} without a password would let anyone on the network use the app. "
            "Add --password-file, or use --host 127.0.0.1."
        )
    return Options(
        host=args.host,
        port=args.port,
        data_dir=Path(args.data_dir).expanduser().resolve(),
        password_file=password_file,
        dev=args.dev,
        skip_build=args.skip_build,
    )


def app_environment(options: Options) -> dict[str, str]:
    """Variables for the app. `guix shell --container` starts with an empty environment."""
    env = {
        "HOST": options.host,
        "PORT": str(options.port),
        "DATA_DIR": str(options.data_dir),
        # The container has no writable home; keep npm/pnpm caches inside the project.
        "HOME": str(PROJECT_DIR / ".tools" / "home"),
    }
    if options.password_file:
        env["TIMELINE_PASSWORD_FILE"] = CONTAINER_PASSWORD_FILE
    else:
        env["AUTH_MODE"] = "disabled"
    return env


def inside_project(path: Path) -> bool:
    return path == PROJECT_DIR or PROJECT_DIR in path.parents


def container_mounts(options: Options) -> list[str]:
    """The project folder is shared automatically; add the data folder and the password file."""
    mounts = [] if inside_project(options.data_dir) else [f"--share={options.data_dir}"]
    if options.password_file:
        mounts.append(f"--expose={options.password_file}={CONTAINER_PASSWORD_FILE}")
    return mounts


def node_version_check() -> str:
    return (
        "major=$(node -p \"process.versions.node.split('.')[0]\")\n"
        f'if [ "$major" -lt {MIN_NODE_MAJOR} ]; then\n'
        f'  echo "Timeline needs Node.js {MIN_NODE_MAJOR}+, but this Guix channel provides $(node -v).'
        ' Run guix pull, or use a channel with a newer node." >&2\n'
        "  exit 1\n"
        "fi"
    )


def start_command(options: Options) -> list[str]:
    if options.dev:
        return ['exec pnpm dev --host "$HOST" --port "$PORT"']
    build = [] if options.skip_build else ["pnpm build"]
    return [*build, "exec pnpm start"]


def inner_script(options: Options) -> str:
    """Shell commands run inside the container: check Node, install, build, start."""
    return "\n".join(
        [
            "set -euo pipefail",
            node_version_check(),
            'export PATH="$PWD/.tools/node_modules/.bin:$PATH"',
            f"command -v pnpm >/dev/null || npm install --prefix .tools pnpm@{PNPM_VERSION}",
            # Reinstalling is expected when node_modules/ was created outside this shell;
            # without this pnpm asks for confirmation, which fails with no terminal.
            "pnpm install --frozen-lockfile --config.confirmModulesPurge=false",
            'mkdir -p "$DATA_DIR"',
            *start_command(options),
        ]
    )


def guix_command(options: Options) -> list[str]:
    env_args = [f"{key}={value}" for key, value in app_environment(options).items()]
    return [
        "guix", "shell", "--container", "--network", "--emulate-fhs",
        "-m", str(PROJECT_DIR / "manifest.scm"),
        *container_mounts(options),
        "--", "env", *env_args, "bash", "-c", inner_script(options),
    ]  # fmt: skip


def run(command: list[str]) -> int:
    try:
        return subprocess.call(command, cwd=PROJECT_DIR)
    except KeyboardInterrupt:
        return 130


def main(argv: list[str]) -> int:
    args = parse_args(argv)
    options = check_options(args)
    command = guix_command(options)
    if args.dry_run:
        print(shlex.join(command))
        return 0
    if not (PROJECT_DIR / "manifest.scm").is_file():
        print(f"manifest.scm not found in {PROJECT_DIR}. Put this script in the Timeline project root.", file=sys.stderr)
        return 1
    if shutil.which("guix") is None:
        print(f"guix was not found on PATH. Install GNU Guix: {GUIX_INSTALL_URL}", file=sys.stderr)
        return 127
    print(f"Starting Timeline on http://{options.host}:{options.port} (data in {options.data_dir})", file=sys.stderr)
    return run(command)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
