import os
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class InstallTimerTests(unittest.TestCase):
    def test_install_starts_scheduled_timers_without_starting_services(self):
        with tempfile.TemporaryDirectory(prefix="timeline-install-") as directory:
            sandbox = Path(directory)
            install_root = sandbox / "checkout"
            shutil.copytree(ROOT / "deploy", install_root / "deploy")
            script = install_root / "deploy" / "install"
            replacements = {
                "/etc/timeline/deploy.env": str(sandbox / "etc/timeline/deploy.env"),
                "/etc/timeline/app.env": str(sandbox / "etc/timeline/app.env"),
                "/etc/letsencrypt": str(sandbox / "etc/letsencrypt"),
                "/etc/timeline": str(sandbox / "etc/timeline"),
                "/var/www/letsencrypt/.well-known/acme-challenge": str(sandbox / "var/www/letsencrypt/.well-known/acme-challenge"),
                "/usr/local/libexec/timeline": str(sandbox / "usr/local/libexec/timeline"),
                "/var/lib/timeline/data": str(sandbox / "var/lib/timeline/data"),
                "/etc/systemd/system": str(sandbox / "etc/systemd/system"),
                "/etc/nginx/sites-available/timeline": str(sandbox / "etc/nginx/sites-available/timeline"),
                "/usr/local/share/timeline-nginx-tls.conf": str(sandbox / "usr/local/share/timeline-nginx-tls.conf"),
                "/etc/nginx/sites-enabled/default": str(sandbox / "etc/nginx/sites-enabled/default"),
                "/etc/nginx/sites-available/default": str(sandbox / "etc/nginx/sites-available/default"),
                "/etc/nginx/sites-enabled/timeline": str(sandbox / "etc/nginx/sites-enabled/timeline"),
            }
            source = script.read_text().replace(
                "[[ $EUID == 0 ]] || { echo 'run as root' >&2; exit 1; }",
                ": # Test sandbox runs without root privileges.\n",
            )
            pattern = re.compile("|".join(re.escape(path) for path in sorted(replacements, key=len, reverse=True)))
            source = pattern.sub(lambda match: replacements[match.group()], source)
            script.write_text(source)

            config_dir = sandbox / "etc/timeline"
            config_dir.mkdir(parents=True)
            deploy_env = config_dir / "deploy.env"
            deploy_env.write_text(
                "TIMELINE_PUBLIC_IP=203.0.113.10\n"
                "TIMELINE_ACME_EMAIL=ops@example.invalid\n"
                "BACKUP_BUCKET=gs://test-bucket/backups\n"
            )
            deploy_env.chmod(0o600)
            app_env = config_dir / "app.env"
            app_env.write_text(
                "AUTH_MODE=required\n"
                "AUTH_PASSWORD_HASH=scrypt$" + "a" * 32 + "$" + "b" * 64 + "\n"
                "AUTH_SESSION_SECRET=" + "c" * 32 + "\n"
                "AUTH_COOKIE_SECURE=true\n"
                "ORIGIN=https://203.0.113.10\n"
                "ADDRESS_HEADER=x-real-ip\n"
            )
            app_env.chmod(0o600)

            stub_bin = sandbox / "bin"
            stub_bin.mkdir()
            log = sandbox / "calls.log"
            for name in ("podman", "systemctl", "nginx", "curl", "flock", "tar", "gcloud", "git", "chown", "readlink", "install", "rm", "ln"):
                stub = stub_bin / name
                stub.write_text(
                    "#!/bin/sh\n"
                    f"printf '%s' '{name}' >> \"$CALL_LOG\"\n"
                    "for arg do printf ' %s' \"$arg\" >> \"$CALL_LOG\"; done\n"
                    "printf '\\n' >> \"$CALL_LOG\"\n"
                    + ("[ \"$1\" = -c ] && exit 0\n" if name == "nginx" else "")
                    + ("exit 0\n")
                )
                stub.chmod(0o755)
            stat = stub_bin / "stat"
            stat.write_text("#!/bin/sh\nprintf '0:600\\n'\n")
            stat.chmod(0o755)

            env = os.environ.copy()
            env.update({"PATH": f"{stub_bin}:{os.environ['PATH']}", "CALL_LOG": str(log)})
            result = subprocess.run(["bash", str(script)], cwd=install_root, env=env, text=True, capture_output=True)
            self.assertEqual(result.returncode, 0, result.stderr)

            calls = log.read_text().splitlines()
            self.assertIn("systemctl start timeline-backup.timer timeline-tls-renew.timer", calls)
            self.assertNotIn("systemctl start timeline.service", calls)
            self.assertNotIn("systemctl start timeline-tls-renew.service", calls)
            enable_index = calls.index("systemctl enable timeline.service timeline-backup.timer timeline-tls-renew.timer")
            nginx_index = calls.index("systemctl restart nginx")
            start_index = calls.index("systemctl start timeline-backup.timer timeline-tls-renew.timer")
            self.assertGreater(start_index, enable_index)
            self.assertGreater(start_index, nginx_index)


if __name__ == "__main__":
    unittest.main()
