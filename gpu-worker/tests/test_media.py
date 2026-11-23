import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
os.environ["ALLOWED_MEDIA_HOST"] = "media.example.com"
import media  # noqa: E402

GOOD = "https://media.example.com/storage/v1/object/sign/gpu-inputs/u/faces/f.jpg?token=abc"


class FakeResponse:
    def __init__(self, status=200, headers=None, body=b"x", redirect=False):
        self.status_code = status
        self.headers = headers or {"Content-Type": "image/jpeg"}
        self._body = body
        self.is_redirect = redirect
        self.is_permanent_redirect = False

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def close(self):
        pass

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError("http error")

    def iter_content(self, chunk_size=1):
        for i in range(0, len(self._body), chunk_size):
            yield self._body[i:i + chunk_size]


class CheckUrlTests(unittest.TestCase):
    def test_accepts_signed_download_link(self):
        self.assertEqual(media.check_url(GOOD), GOOD)

    def test_rejects_other_host(self):
        with self.assertRaises(ValueError):
            media.check_url(GOOD.replace("media.example.com", "evil.example.com"))

    def test_rejects_plain_http(self):
        with self.assertRaises(ValueError):
            media.check_url(GOOD.replace("https://", "http://"))

    def test_rejects_userinfo_trick(self):
        with self.assertRaises(ValueError):
            media.check_url("https://media.example.com@evil.example.com/storage/v1/object/sign/a?token=x")

    def test_rejects_non_storage_path(self):
        with self.assertRaises(ValueError):
            media.check_url("https://media.example.com/auth/v1/user?token=x")

    def test_upload_needs_upload_path(self):
        with self.assertRaises(ValueError):
            media.check_url(GOOD, upload=True)


class DownloadTests(unittest.TestCase):
    def test_refuses_redirects(self):
        with mock.patch.object(media.requests, "get", return_value=FakeResponse(302, {"Location": "https://evil.example.com/"}, redirect=True)) as get:
            with self.assertRaises(ValueError):
                media.download_bytes(GOOD, image_only=True)
            self.assertFalse(get.call_args.kwargs["allow_redirects"])

    def test_refuses_oversized_body(self):
        with mock.patch.object(media.requests, "get", return_value=FakeResponse(body=b"x" * 2000)):
            with self.assertRaises(ValueError):
                media.download_bytes(GOOD, limit=1000)

    def test_refuses_non_image_face(self):
        with mock.patch.object(media.requests, "get", return_value=FakeResponse(headers={"Content-Type": "text/html"})):
            with self.assertRaises(ValueError):
                media.download_bytes(GOOD, image_only=True)

    def test_returns_image_bytes(self):
        with mock.patch.object(media.requests, "get", return_value=FakeResponse(body=b"abc")):
            self.assertEqual(media.download_bytes(GOOD, image_only=True), b"abc")


if __name__ == "__main__":
    unittest.main()
