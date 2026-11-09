"""Optional end-to-end checks against an isolated real nginx process."""

from __future__ import annotations

import http.client
import os
import shutil
import socket
import ssl
import subprocess
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
TEMPLATE = REPO / "deploy/nginx-timeline.conf"
SCRATCH = Path(os.environ.get("TMPDIR", "/opt/data/cache/scratch"))
LIMIT = 16 * 1024


class UpstreamHandler(BaseHTTPRequestHandler):
    records: list[tuple[str, dict[str, str], int]] = []
    lock = threading.Lock()

    def do_POST(self) -> None:
        if self.headers.get("Transfer-Encoding", "").lower() == "chunked":
            length = 0
            while (line := self.rfile.readline().strip()) != b"0":
                size = int(line.split(b";", 1)[0], 16)
                length += size
                self.rfile.read(size + 2)
            self.rfile.readline()
        else:
            length = int(self.headers.get("Content-Length", "0"))
            self.rfile.read(length)
        with self.lock:
            self.records.append((self.path, {key.lower(): value for key, value in self.headers.items()}, length))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"upstream-ok")

    do_GET = do_POST

    def log_message(self, format: str, *args: object) -> None:
        pass


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@unittest.skipUnless(
    (os.environ.get("TIMELINE_TEST_NGINX") or shutil.which("nginx"))
    and shutil.which("openssl"),
    "requires TIMELINE_TEST_NGINX/nginx and openssl",
)
class NginxRuntimeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        SCRATCH.mkdir(parents=True, exist_ok=True)
        cls.temp = tempfile.TemporaryDirectory(prefix="timeline-nginx-test-", dir=SCRATCH)
        cls.addClassCleanup(cls.cleanup_fixture)
        cls.root = Path(cls.temp.name)
        cls.http_port, cls.https_port = free_port(), free_port()
        cls.upstream = ThreadingHTTPServer(("127.0.0.1", 0), UpstreamHandler)
        cls.upstream_thread = threading.Thread(target=cls.upstream.serve_forever, daemon=True)
        cls.upstream_thread.start()
        UpstreamHandler.records.clear()
        cls.cert, cls.key = cls.root / "fixture.crt", cls.root / "fixture.key"
        openssl = shutil.which("openssl")
        nginx = os.environ.get("TIMELINE_TEST_NGINX") or shutil.which("nginx")
        if openssl is None or nginx is None:
            raise unittest.SkipTest("requires TIMELINE_TEST_NGINX/nginx and openssl")
        subprocess.run([
            openssl, "req", "-x509", "-newkey", "rsa:2048", "-nodes",
            "-keyout", str(cls.key), "-out", str(cls.cert), "-days", "1",
            "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1",
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=20)
        template_file = os.environ.get("TIMELINE_TEST_NGINX_TEMPLATE")
        template = Path(template_file).read_text() if template_file else TEMPLATE.read_text()
        template = template.replace("listen 80 default_server;", f"listen 127.0.0.1:{cls.http_port} default_server;")
        template = template.replace("listen 443 ssl default_server;", f"listen 127.0.0.1:{cls.https_port} ssl default_server;")
        template = template.replace("/etc/letsencrypt/live/timeline-ip/fullchain.pem", str(cls.cert))
        template = template.replace("/etc/letsencrypt/live/timeline-ip/privkey.pem", str(cls.key))
        template = template.replace("http://127.0.0.1:3000", f"http://127.0.0.1:{cls.upstream.server_port}")
        for name in ("client_body", "proxy_temp", "fastcgi_temp", "uwsgi_temp", "scgi_temp"):
            (cls.root / name).mkdir()
        (cls.root / "nginx.conf").write_text(
            f"error_log {cls.root}/error.log;\npid {cls.root}/nginx.pid;\n"
            f"events {{ worker_connections 32; }}\nhttp {{\n"
            f"access_log {cls.root}/access.log;\n"
            f"client_body_temp_path {cls.root}/client_body;\n"
            f"proxy_temp_path {cls.root}/proxy_temp;\n"
            f"fastcgi_temp_path {cls.root}/fastcgi_temp;\n"
            f"uwsgi_temp_path {cls.root}/uwsgi_temp;\n"
            f"scgi_temp_path {cls.root}/scgi_temp;\n"
            f"{template}\n}}\n"
        )
        cls.nginx = nginx
        checked = subprocess.run(
            [cls.nginx, "-p", str(cls.root) + "/", "-c", "nginx.conf", "-t"],
            capture_output=True, text=True, timeout=15,
        )
        if checked.returncode:
            raise RuntimeError(f"nginx -t failed: {checked.stderr[-2000:]}")
        cls.runtime_log = (cls.root / "runtime.log").open("w")
        cls.process = subprocess.Popen(
            [cls.nginx, "-p", str(cls.root) + "/", "-c", "nginx.conf", "-g", "daemon off; master_process off;"],
            stdout=subprocess.DEVNULL, stderr=cls.runtime_log,
        )
        cls.context = ssl._create_unverified_context()
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            if cls.process.poll() is not None:
                raise RuntimeError(f"nginx exited: {(cls.root / 'runtime.log').read_text()[-2000:]}")
            try:
                with socket.create_connection(("127.0.0.1", cls.https_port), timeout=0.2) as raw:
                    with cls.context.wrap_socket(raw, server_hostname="127.0.0.1"):
                        pass
                return
            except OSError:
                time.sleep(0.05)
        raise RuntimeError("nginx TLS listener did not become ready within 5 seconds")

    @classmethod
    def cleanup_fixture(cls) -> None:
        if hasattr(cls, "process") and cls.process.poll() is None:
            cls.process.terminate()
            try:
                cls.process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                cls.process.kill()
                cls.process.wait(timeout=3)
        if hasattr(cls, "runtime_log"):
            cls.runtime_log.close()
        if hasattr(cls, "upstream"):
            cls.upstream.shutdown()
            cls.upstream.server_close()
            cls.upstream_thread.join(timeout=2)
        if hasattr(cls, "temp"):
            cls.temp.cleanup()

    def request(self, path: str, body: bytes, chunked: bool = False) -> tuple[int, bytes]:
        conn = http.client.HTTPSConnection("127.0.0.1", self.https_port, timeout=3, context=self.context)
        headers = {"X-Real-IP": "198.51.100.77", "X-Forwarded-For": "203.0.113.8", "X-Forwarded-Proto": "http"}
        if chunked:
            conn.putrequest("POST", path)
            for name, value in headers.items():
                conn.putheader(name, value)
            conn.putheader("Transfer-Encoding", "chunked")
            conn.endheaders()
            conn.send(b"".join(f"{len(body[i:i + 4096]):X}\r\n".encode() + body[i:i + 4096] + b"\r\n" for i in range(0, len(body), 4096)) + b"0\r\n\r\n")
        else:
            conn.request("POST", path, body=body, headers=headers)
        response = conn.getresponse()
        result = response.status, response.read()
        conn.close()
        return result

    def test_login_limit_and_sanitized_proxy_headers(self) -> None:
        self.assertEqual(self.request("/login", b"x" * LIMIT)[0], 200)
        self.assertEqual(self.request("/login/", b"x" * LIMIT)[0], 200)
        for path in ("/login", "/login/", "/login%2f", "/login//", "/%6cogin/"):
            self.assertEqual(self.request(path, b"x" * (LIMIT + 1))[0], 413, path)
            self.assertEqual(self.request(path, b"x" * (LIMIT + 1), chunked=True)[0], 413, path)
        self.assertEqual(self.request("/other", b"x" * (LIMIT + 1))[0], 200)
        with socket.create_connection(("127.0.0.1", self.http_port), timeout=2) as sock:
            sock.sendall(b"GET / HTTP/1.0\r\nHost: localhost\r\n\r\n")
            self.assertIn(b"301", sock.recv(1024))
        records = UpstreamHandler.records
        self.assertEqual([record[0] for record in records], ["/login", "/login/", "/other"])
        for _, headers, _ in records:
            self.assertEqual(headers.get("x-real-ip"), "127.0.0.1")
            self.assertEqual(headers.get("x-forwarded-for"), "127.0.0.1")
            self.assertEqual(headers.get("x-forwarded-proto"), "https")


if __name__ == "__main__":
    unittest.main()
