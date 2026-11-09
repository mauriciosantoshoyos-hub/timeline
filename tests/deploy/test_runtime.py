import io
import os
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class RuntimeScriptTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.log = self.root / "calls.log"
        self.data = self.root / "data"
        self.data.mkdir()
        (self.data / "timeline.db").write_text("db")
        self.config = self.root / "deploy.env"
        self.config.write_text(f"DATA_DIR={self.data}\nBACKUP_BUCKET=gs://test-bucket/backups\n")
        self.config.chmod(0o600)
        self.state = self.root / "state"
        self.state.mkdir()
        (self.state / "current-image").write_text("IMAGE=localhost/timeline:old\n")
        for command in ("podman", "systemctl", "curl", "tar", "gcloud", "flock", "date", "mktemp", "install", "rm", "cp", "nginx", "sleep"):
            self.fake(command)

    def tearDown(self):
        self.tmp.cleanup()

    def fake(self, command, exit_code=0):
        lines = ["#!/bin/sh", f"printf '%s' '{command}' >> \"$CALL_LOG\"", "for arg do printf ' %s' \"$arg\" >> \"$CALL_LOG\"; done", "printf '\\n' >> \"$CALL_LOG\""]
        if command == "podman":
            lines.append("if [ \"$1\" = image ] && [ \"$2\" = inspect ]; then echo sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa; fi")
        if command == "systemctl":
            lines.append("if [ \"$1\" = is-active ]; then echo active; fi")
        lines.append(f"exit {exit_code}")
        path = self.bin / command
        path.write_text("\n".join(lines) + "\n")
        path.chmod(0o755)

    def run_script(self, name, *args, extra=None):
        inherited = {
            key: value for key, value in os.environ.items()
            if key not in {"TIMELINE_PUBLIC_IP", "TIMELINE_ACME_EMAIL"}
        }
        env = inherited | {
            "PATH": f"{self.bin}:{os.environ['PATH']}", "CALL_LOG": str(self.log),
            "TIMELINE_DEPLOY_CONFIG": str(self.config), "TIMELINE_DATA_DIR": str(self.data),
            "TIMELINE_STATE_DIR": str(self.state),
        } | (extra or {})
        return subprocess.run([str(ROOT / "deploy" / name), *args], env=env, text=True, capture_output=True)

    def calls(self):
        return self.log.read_text().splitlines() if self.log.exists() else []

    def test_failed_healthcheck_rolls_back_to_previous_image(self):
        self.fake("curl", exit_code=22)
        result = self.run_script("update", "localhost/timeline:new")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("IMAGE=localhost/timeline:old", (self.state / "current-image").read_text())
        self.assertGreaterEqual(self.calls().count("systemctl restart timeline.service"), 2)

    def test_successful_update_records_immutable_podman_id(self):
        result = self.run_script("update", "localhost/timeline:release")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.state / "current-image").read_text(), "IMAGE=sha256:" + "a" * 64 + chr(10), result.stdout + result.stderr)

    def test_backup_restarts_service_when_archive_upload_fails(self):
        self.fake("gcloud", exit_code=1)
        result = self.run_script("backup")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("systemctl start timeline.service", self.calls())

    def test_restore_rejects_unsafe_archive_before_replacing_data(self):
        archive = self.root / "bad.tar.gz"
        with tarfile.open(archive, "w:gz") as bad_archive:
            info = tarfile.TarInfo("../outside")
            info.size = 3
            bad_archive.addfile(info, io.BytesIO(b"bad"))
        (self.bin / "cp").unlink()
        (self.bin / "mktemp").unlink()
        result = self.run_script("restore", str(archive))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("unsafe archive member", result.stderr)
        self.assertEqual((self.data / "timeline.db").read_text(), "db")

    def test_update_rejects_missing_image_argument(self):
        self.assertNotEqual(self.run_script("update").returncode, 0)

    def test_tls_issue_uses_ip_shortlived_webroot_profile(self):
        result = self.run_script("tls-issue", extra={"TIMELINE_PUBLIC_IP": "203.0.113.10", "TIMELINE_ACME_EMAIL": "ops@example.invalid"})
        self.assertEqual(result.returncode, 0, result.stderr)
        call = "\n".join(self.calls())
        self.assertIn("--preferred-profile shortlived", call)
        self.assertIn("--ip-address 203.0.113.10", call)

    def test_tls_issue_reads_ip_and_email_from_config(self):
        self.config.write_text(
            "TIMELINE_PUBLIC_IP=203.0.113.10\n"
            "TIMELINE_ACME_EMAIL=ops@example.invalid\n"
        )
        result = self.run_script("tls-issue")
        self.assertEqual(result.returncode, 0, result.stderr)
        call = "\n".join(self.calls())
        self.assertIn("--ip-address 203.0.113.10", call)
        self.assertIn("--email ops@example.invalid", call)

    def test_tls_renew_reads_ip_from_config(self):
        self.config.write_text("TIMELINE_PUBLIC_IP=203.0.113.10\n")
        result = self.run_script("tls-renew")
        self.assertEqual(result.returncode, 0, result.stderr)
        call = "\n".join(self.calls())
        self.assertIn(" renew --webroot ", call)
        self.assertIn("--preferred-profile shortlived", call)

    def test_tls_commands_reject_insecure_config_before_external_commands(self):
        self.config.chmod(0o644)
        for script in ("tls-issue", "tls-renew"):
            result = self.run_script(script)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("mode 0600", result.stderr)
        self.assertEqual(self.calls(), [])

    def test_tls_commands_reject_missing_ip_before_external_commands(self):
        for script in ("tls-issue", "tls-renew"):
            result = self.run_script(script)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("TIMELINE_PUBLIC_IP", result.stderr)
        self.assertEqual(self.calls(), [])

    def test_tls_commands_reject_invalid_ip_before_external_commands(self):
        self.config.write_text(
            "TIMELINE_PUBLIC_IP=not-an-ip\nTIMELINE_ACME_EMAIL=ops@example.invalid\n"
        )
        for script in ("tls-issue", "tls-renew"):
            result = self.run_script(script)
            self.assertEqual(result.returncode, 2)
            self.assertIn("IPv4", result.stderr)
        self.assertEqual(self.calls(), [])

    def test_tls_issue_rejects_missing_email_before_external_commands(self):
        self.config.write_text("TIMELINE_PUBLIC_IP=203.0.113.10\n")
        result = self.run_script("tls-issue")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("TIMELINE_ACME_EMAIL", result.stderr)
        self.assertEqual(self.calls(), [])


if __name__ == "__main__":
    unittest.main()
