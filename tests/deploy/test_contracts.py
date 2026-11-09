import re
import shlex
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class DeploymentContractTests(unittest.TestCase):
    def test_service_binds_only_loopback_and_mounts_external_data(self):
        unit = (ROOT / "deploy/timeline.service").read_text()
        self.assertIn("127.0.0.1:3000:3000", unit)
        self.assertIn("/var/lib/timeline/data:/app/data:Z", unit)
        self.assertIn("/etc/timeline/app.env", unit)
        self.assertIn("EnvironmentFile=/var/lib/timeline/current-image", unit)

    def test_nginx_forwards_client_ip_and_serves_acme_bootstrap(self):
        proxy = (ROOT / "deploy/nginx-timeline.conf").read_text()
        bootstrap = (ROOT / "deploy/nginx-bootstrap.conf").read_text()
        self.assertIn("proxy_set_header X-Real-IP $remote_addr", proxy)
        self.assertIn("proxy_set_header X-Forwarded-For $remote_addr", proxy)
        self.assertIn("127.0.0.1:3000", proxy)
        self.assertIn("/.well-known/acme-challenge/", bootstrap)
        self.assertNotIn("ssl_certificate", bootstrap)

    def test_backup_and_renewal_timers_are_persistent(self):
        for name in ("timeline-backup.timer", "timeline-tls-renew.timer"):
            self.assertIn("Persistent=true", (ROOT / "deploy" / name).read_text())
        renewal = (ROOT / "deploy/tls-renew").read_text()
        self.assertIn("--deploy-hook", renewal)
        self.assertIn("systemctl reload nginx", renewal)

    def test_install_refuses_to_create_credentials(self):
        install = (ROOT / "deploy/install").read_text()
        self.assertIn("create $path before setup", install)
        self.assertIn("AUTH_PASSWORD_HASH", install)
        self.assertIn("AUTH_SESSION_SECRET", install)

    def test_post_receive_example_deploys_only_master(self):
        readme = (ROOT / "deploy/README.md").read_text()
        match = re.search(r"```sh\n(#!/bin/sh\n.*?)\n```", readme, re.DOTALL)
        if match is None:
            self.fail("The documented post-receive hook is missing")
        with tempfile.TemporaryDirectory(prefix="timeline-hook-") as directory:
            update = Path(directory) / "git-update"
            update.write_text('#!/bin/sh\nprintf "%s\\n" "$@"\n')
            update.chmod(0o700)
            script = match.group(1).replace(
                "/usr/local/libexec/timeline/git-update", shlex.quote(str(update))
            )
            commit = "b" * 40
            for branch in ("master", "main", "feature/fixture"):
                result = subprocess.run(
                    ["/bin/sh", "-c", script],
                    input=f"{'a' * 40} {commit} refs/heads/{branch}\n",
                    capture_output=True, text=True, env={}, timeout=5,
                )
                self.assertEqual(result.returncode, 0, result.stderr)
                expected = f"/srv/git/timeline.git\n{commit}\n" if branch == "master" else ""
                self.assertEqual(result.stdout, expected, branch)


if __name__ == "__main__":
    unittest.main()
