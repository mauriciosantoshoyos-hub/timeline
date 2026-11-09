import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class NginxLoginContractTests(unittest.TestCase):
    def setUp(self):
        config = (ROOT / "deploy/nginx-timeline.conf").read_text()
        self.https = config.split("listen 443 ssl default_server;", 1)[1]

    def test_login_has_a_small_body_limit_before_proxy_buffering(self):
        login = re.search(r"location = /login\s*\{([^}]+)\}", self.https)
        if login is None:
            self.fail("Login needs its own proxy body limit")
        self.assertIn("client_max_body_size 16k;", login.group(1))
        self.assertIn("proxy_pass http://127.0.0.1:3000;", login.group(1))

    def test_trailing_slash_login_has_the_same_small_body_limit(self):
        login = re.search(r"location = /login/\s*\{([^}]+)\}", self.https)
        if login is None:
            self.fail("Trailing-slash login needs the same proxy body limit")
        self.assertIn("client_max_body_size 16k;", login.group(1))
        self.assertIn("proxy_pass http://127.0.0.1:3000;", login.group(1))

    def test_other_routes_keep_the_larger_request_limit(self):
        shared = self.https.split("location", 1)[0]
        self.assertIn("client_max_body_size 32m;", shared)

    def test_all_proxy_locations_inherit_sanitized_client_headers(self):
        shared = self.https.split("location", 1)[0]
        for header in (
            "Host $host", "X-Real-IP $remote_addr",
            "X-Forwarded-For $remote_addr", "X-Forwarded-Proto https",
        ):
            self.assertIn(f"proxy_set_header {header};", shared)
        locations = self.https[len(shared):]
        self.assertNotIn("proxy_set_header", locations)


if __name__ == "__main__":
    unittest.main()
