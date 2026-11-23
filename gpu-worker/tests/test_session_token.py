import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from session_token import sign_stream_token, sign_usage_report, verify_stream_token  # noqa: E402

SECRET = "x" * 40


class TokenTests(unittest.TestCase):
    def test_valid_token(self):
        claims = {"v": 1, "job": "j", "sub": "u", "exp": 2_000_000_000, "max": 600, "quality": "standard"}
        self.assertEqual(verify_stream_token(SECRET, sign_stream_token(SECRET, claims), now=1_000)["job"], "j")

    def test_wrong_secret(self):
        token = sign_stream_token(SECRET, {"v": 1, "exp": 2_000_000_000})
        self.assertIsNone(verify_stream_token("y" * 40, token, now=1_000))

    def test_expired(self):
        token = sign_stream_token(SECRET, {"v": 1, "exp": 100})
        self.assertIsNone(verify_stream_token(SECRET, token, now=101))

    def test_tampered(self):
        token = sign_stream_token(SECRET, {"v": 1, "exp": 2_000_000_000, "max": 60})
        payload, sig = token.split(".")
        forged = sign_stream_token(SECRET, {"v": 1, "exp": 2_000_000_000, "max": 99999}).split(".")[0]
        self.assertIsNone(verify_stream_token(SECRET, f"{forged}.{sig}", now=1_000))

    def test_ts_token(self):
        ts_token = os.environ.get("TS_TOKEN")
        if ts_token:
            self.assertEqual(verify_stream_token(SECRET, ts_token, now=1_000)["job"], "11111111-1111-1111-1111-111111111111")
        ts_sig = os.environ.get("TS_SIG")
        if ts_sig:
            self.assertEqual(sign_usage_report(SECRET, "1700000000", '{"a":1}'), ts_sig)


if __name__ == "__main__":
    unittest.main()
