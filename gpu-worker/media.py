"""Downloading inputs and uploading results through signed Supabase Storage links only.

Every request goes over HTTPS to ALLOWED_MEDIA_HOST, to a signed storage path, with redirects disabled,
so a job or session can't make the GPU fetch from (or send results to) any other server.
"""
from __future__ import annotations

import os
from urllib.parse import urlparse

import requests

MAX_DOWNLOAD_BYTES = int(os.environ.get("MAX_DOWNLOAD_BYTES", str(500 * 1024 * 1024)))
SIGNED_DOWNLOAD_PREFIX = "/storage/v1/object/sign/"
SIGNED_UPLOAD_PREFIX = "/storage/v1/object/upload/sign/"
IMAGE_TYPES = ("image/jpeg", "image/png", "image/webp")


def allowed_host() -> str:
    host = os.environ.get("ALLOWED_MEDIA_HOST", "").strip().lower()
    if not host:
        raise RuntimeError("ALLOWED_MEDIA_HOST is not set (the host of the app's signed storage links)")
    return host


def check_url(url: str, upload: bool = False) -> str:
    """Accepts only https://ALLOWED_MEDIA_HOST/storage/v1/object/(upload/)sign/... links."""
    parsed = urlparse(url)
    if (
        parsed.scheme != "https"
        or (parsed.hostname or "").lower() != allowed_host()
        or parsed.port not in (None, 443)
        or parsed.username is not None
        or parsed.password is not None
    ):
        raise ValueError("media URL is not an allowed signed storage link")
    prefix = SIGNED_UPLOAD_PREFIX if upload else SIGNED_DOWNLOAD_PREFIX
    if not parsed.path.startswith(prefix) or ".." in parsed.path.split("/") or "token=" not in parsed.query:
        raise ValueError("media URL is not an allowed signed storage link")
    return url


def _reject_redirect(res: requests.Response) -> None:
    if res.is_redirect or res.is_permanent_redirect or 300 <= res.status_code < 400:
        res.close()
        raise ValueError("media download was redirected; refusing to follow")


def download(url: str, dest: str) -> str:
    check_url(url)
    with requests.get(url, stream=True, timeout=(10, 120), allow_redirects=False) as res:
        _reject_redirect(res)
        res.raise_for_status()
        size = 0
        with open(dest, "wb") as fh:
            for chunk in res.iter_content(chunk_size=1 << 20):
                size += len(chunk)
                if size > MAX_DOWNLOAD_BYTES:
                    raise ValueError("input file is too large")
                fh.write(chunk)
    return dest


def download_bytes(url: str, limit: int = 20 * 1024 * 1024, image_only: bool = False) -> bytes:
    check_url(url)
    with requests.get(url, stream=True, timeout=(10, 60), allow_redirects=False) as res:
        _reject_redirect(res)
        res.raise_for_status()
        if image_only:
            ctype = res.headers.get("Content-Type", "").split(";")[0].strip().lower()
            if ctype not in IMAGE_TYPES:
                raise ValueError("face image has an unsupported type")
        declared = res.headers.get("Content-Length")
        if declared and declared.isdigit() and int(declared) > limit:
            raise ValueError("file is too large")
        chunks, size = [], 0
        for chunk in res.iter_content(chunk_size=1 << 16):
            size += len(chunk)
            if size > limit:
                raise ValueError("file is too large")
            chunks.append(chunk)
    return b"".join(chunks)


def upload(signed_upload_url: str, path: str, content_type: str) -> None:
    check_url(signed_upload_url, upload=True)
    with open(path, "rb") as fh:
        res = requests.put(signed_upload_url, data=fh, headers={"Content-Type": content_type, "x-upsert": "true"}, timeout=(10, 600), allow_redirects=False)
    if res.status_code >= 300:
        raise RuntimeError(f"result upload failed ({res.status_code})")
