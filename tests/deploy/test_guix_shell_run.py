import importlib.util
import os
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "guix_shell_run.py"

spec = importlib.util.spec_from_file_location("guix_shell_run", SCRIPT)
assert spec is not None and spec.loader is not None
guix_shell_run = importlib.util.module_from_spec(spec)
sys.modules["guix_shell_run"] = guix_shell_run  # dataclasses look the module up here
spec.loader.exec_module(guix_shell_run)

# Stand-in for guix: logs its arguments, then runs the command after "--" with only
# the stub tools below on PATH, like the container's empty environment. It runs in an
# empty folder so the real project's .tools/pnpm cannot shadow the stubs.
FAKE_GUIX = """#!/usr/bin/env bash
printf '%s\\n' "$@" > "$LOG_DIR/guix-args"
while [ "$1" != "--" ]; do shift; done
shift
cd "$FAKE_PROJECT"
exec env -i PATH="$STUB_PATH" LOG_DIR="$LOG_DIR" "$@"
"""
FAKE_PNPM = '#!/bin/sh\necho "pnpm $*" >> "$LOG_DIR/calls"\n'
FAKE_NPM = '#!/bin/sh\necho "npm $*" >> "$LOG_DIR/calls"\n'


def parse(*argv):
    return guix_shell_run.check_options(guix_shell_run.parse_args(list(argv)))


def executable(path: Path, text: str) -> None:
    path.write_text(text)
    path.chmod(path.stat().st_mode | stat.S_IXUSR)


class GuixShellRunTests(unittest.TestCase):
    def test_defaults_to_local_only_without_a_password(self):
        options = parse()
        env = guix_shell_run.app_environment(options)
        self.assertEqual(env["HOST"], "127.0.0.1")
        self.assertEqual(env["PORT"], "3000")
        self.assertEqual(env["AUTH_MODE"], "disabled")
        self.assertEqual(Path(env["DATA_DIR"]), ROOT / "data")
        self.assertNotIn("TIMELINE_PASSWORD_FILE", env)

    def test_runs_the_readme_guix_shell_with_the_project_manifest(self):
        command = guix_shell_run.guix_command(parse())
        separator = command.index("--")
        self.assertEqual(
            command[:7],
            ["guix", "shell", "--container", "--network", "--emulate-fhs", "-m", str(ROOT / "manifest.scm")],
        )
        self.assertEqual(command[separator + 1], "env")
        self.assertEqual(command[-3:-1], ["bash", "-c"])
        self.assertIn("exec pnpm start", command[-1])
        self.assertIn("pnpm build", command[-1])

    def test_shares_an_outside_data_folder_and_exposes_the_password_file_read_only(self):
        with tempfile.TemporaryDirectory() as directory:
            password = Path(directory) / "password"
            password.write_text("fixture-password-123\n")
            options = parse("--host", "0.0.0.0", "--data-dir", directory, "--password-file", str(password))
            env = guix_shell_run.app_environment(options)
            mounts = guix_shell_run.container_mounts(options)
        resolved = Path(directory).resolve()
        self.assertEqual(env["TIMELINE_PASSWORD_FILE"], "/run/timeline/password")
        self.assertNotIn("AUTH_MODE", env)
        self.assertEqual(mounts, [f"--share={resolved}", f"--expose={resolved / 'password'}=/run/timeline/password"])
        self.assertFalse(any("fixture-password" in arg for arg in guix_shell_run.guix_command(options)))

    def test_does_not_share_a_data_folder_inside_the_project(self):
        self.assertEqual(guix_shell_run.container_mounts(parse("--data-dir", str(ROOT / "data"))), [])

    def test_dev_and_skip_build_choose_the_start_command(self):
        self.assertEqual(
            guix_shell_run.start_command(parse("--dev")), ['exec pnpm dev --host "$HOST" --port "$PORT"']
        )
        self.assertEqual(guix_shell_run.start_command(parse("--skip-build")), ["exec pnpm start"])

    def test_refuses_unsafe_or_invalid_options_with_a_fix(self):
        cases = [
            (["--host", "0.0.0.0"], "--password-file"),
            (["--password-file", "/nonexistent/password"], "does not exist"),
            (["--port", "0"], "between 1 and"),
            (["--port", "70000"], "between 1 and"),
        ]
        for argv, message in cases:
            with self.subTest(argv=argv), self.assertRaises(SystemExit) as raised:
                parse(*argv)
            self.assertIn(message, str(raised.exception))

    def test_dry_run_prints_a_shell_ready_command(self):
        result = subprocess.run(
            [sys.executable, str(SCRIPT), "--dry-run"], capture_output=True, text=True, check=True
        )
        self.assertTrue(result.stdout.startswith("guix shell --container"))

    def test_explains_how_to_install_guix_when_it_is_missing(self):
        result = subprocess.run(
            [sys.executable, str(SCRIPT)],
            capture_output=True,
            text=True,
            env={"PATH": str(Path(sys.executable).parent)},
        )
        self.assertEqual(result.returncode, 127)
        self.assertIn("Install GNU Guix", result.stderr)
        self.assertNotIn("Starting Timeline", result.stderr)

    def run_with_fake_tools(self, node_major: str, *argv: str) -> tuple[subprocess.CompletedProcess, Path]:
        work = Path(tempfile.mkdtemp())
        self.addCleanup(subprocess.run, ["rm", "-rf", str(work)])
        bin_dir, stubs, logs, project = work / "bin", work / "stubs", work / "logs", work / "project"
        for folder in (bin_dir, stubs, logs, project):
            folder.mkdir()
        executable(bin_dir / "guix", FAKE_GUIX)
        fake_node = f'#!/bin/sh\necho "{node_major}"\n'  # answers the script's version query
        for name, text in (("node", fake_node), ("pnpm", FAKE_PNPM), ("npm", FAKE_NPM)):
            executable(stubs / name, text)
        for tool in ("bash", "mkdir", "env", "sh"):
            (stubs / tool).symlink_to(subprocess.check_output(["which", tool], text=True).strip())
        env = {
            **os.environ,
            "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}",
            "STUB_PATH": str(stubs),
            "LOG_DIR": str(logs),
            "FAKE_PROJECT": str(project),
        }
        result = subprocess.run(
            [sys.executable, str(SCRIPT), "--data-dir", str(work / "data"), *argv],
            capture_output=True,
            text=True,
            env=env,
            cwd=work,
        )
        return result, work

    def test_inside_the_shell_installs_dependencies_builds_and_starts(self):
        result, work = self.run_with_fake_tools("26")
        self.assertEqual(result.returncode, 0, result.stderr)
        calls = (work / "logs" / "calls").read_text().splitlines()
        self.assertEqual(
            calls,
            [
                "pnpm install --frozen-lockfile --config.confirmModulesPurge=false",
                "pnpm build",
                "pnpm start",
            ],
        )
        self.assertTrue((work / "data").is_dir())

    def test_stops_with_a_clear_message_when_guix_provides_an_old_node(self):
        result, work = self.run_with_fake_tools("22")
        self.assertEqual(result.returncode, 1)
        self.assertIn("needs Node.js 26+", result.stderr)
        self.assertFalse((work / "logs" / "calls").exists())


if __name__ == "__main__":
    unittest.main()
