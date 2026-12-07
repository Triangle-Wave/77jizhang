"""Bearer-authenticated App routes over the existing Supabase ledger."""
import base64
import binascii
import hashlib
import hmac
import html
import ipaddress
import json
import os
import re
import secrets
import shutil
import smtplib
import ssl
import tempfile
import threading
import time
import uuid
import zipfile
from collections import OrderedDict, deque
from email.headerregistry import Address
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, quote, urlsplit
from urllib.request import Request, urlopen

MAX_TOTAL = 512 * 1024 * 1024
MAX_ARCHIVE = 544 * 1024 * 1024
MAX_DOCUMENT = 128 * 1024 * 1024
MAX_MEDIA = 5 * 1024 * 1024
MAX_PHOTO = 6 * 1024 * 1024
UUID = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"
HASH = r"[0-9a-f]{64}"
PHOTO = rf"{HASH}\.jpg"
REQUIRED_PLAN_FILES = {"wishes.json", "wish_records.json", "payment_plans.json"}
PLAN_FILES = REQUIRED_PLAN_FILES | {
    "account_snapshots.json",
    "ledger_books.json",
    "merchant_rules.json",
    "monthly_budgets.json",
    "installment_plans.json",
    "credit_card_cycles.json",
    "user_milestones.json",
    "subcategories.json",
}
PUBLIC_URL = os.environ["SUPABASE_PUBLIC_URL"].rstrip("/")
ANON = os.environ["ANON_KEY"]
SERVICE_ROLE_KEY = os.environ.get("SERVICE_ROLE_KEY", "")
VIP_WEBHOOK_SECRET = os.environ.get("VIP_WEBHOOK_SECRET", "")
EMAIL_PROVIDER = (os.environ.get("EMAIL_PROVIDER", "auto") or "auto").strip().lower()
RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "").strip()
RESEND_API_URL = (os.environ.get("RESEND_API_URL", "https://api.resend.com/emails") or "https://api.resend.com/emails").strip()
SMTP_HOST = os.environ.get("SMTP_HOST", "").strip()
SMTP_PORT = int((os.environ.get("SMTP_PORT", "465") or "465").strip())
SMTP_USER = os.environ.get("SMTP_USER", "").strip()
SMTP_PASS = os.environ.get("SMTP_PASS", "").strip()
SMTP_ADMIN_EMAIL = os.environ.get("SMTP_ADMIN_EMAIL", "").strip()
SMTP_REPLY_TO = os.environ.get("SMTP_REPLY_TO", "").strip()
SMTP_FROM = SMTP_ADMIN_EMAIL or SMTP_USER
SMTP_SENDER_NAME = (os.environ.get("SMTP_SENDER_NAME", "77记账") or "77记账").strip()
SMTP_USE_TLS = (os.environ.get("SMTP_USE_TLS", "true") or "true").strip().lower() not in ("0", "false", "no")
RATE_PROOF = hashlib.sha256(b"ledger-rate-source-v1\0" + SERVICE_ROLE_KEY.encode()).hexdigest()
EMAIL_CODE_HMAC_KEY = hashlib.sha256(b"ledger-email-code-v1\0" + SERVICE_ROLE_KEY.encode()).digest()
REAL_EMAIL_RE = re.compile(
    r"^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$"
)
SIX_DIGIT_CODE_RE = re.compile(r"^[0-9]{6}$")
THEME_PACK_FILE_RE = re.compile(r"^(?:manifest\.json|theme-[a-z0-9-]{1,64}\.zip)$")
invalid_signatures = OrderedDict()
invalid_lock = threading.Lock()
PWA_ROOT = os.path.realpath("/srv/pwa")
THEME_PACKS_ROOT = os.path.realpath(os.environ.get("THEME_PACKS_DIR", "/srv/theme-packs"))
PWA_MIMES = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".json": "application/json; charset=utf-8",
}


class ApiError(Exception):
    def __init__(self, status, message, code=None):
        super().__init__(message)
        self.status, self.code = status, code


def upstream_error(exc):
    if exc.code >= 500:
        return ApiError(502, "账本服务暂不可用")
    try:
        data = json.loads(exc.read(65536))
        if not isinstance(data, dict):
            raise ValueError()
        status = int(data.get("statusCode", exc.code))
        if not 400 <= status < 500:
            raise ValueError()
    except (ValueError, TypeError, UnicodeError):
        return ApiError(502, "账本服务返回异常")
    code = data.get("code")
    code = code if isinstance(code, str) and re.fullmatch(r"(?:[A-Z0-9]{5}|PGRST[0-9]{3})", code) else None
    message = data.get("message", data.get("msg"))
    # Only the application SQL contract is allowed to supply user-facing messages.
    # Infrastructure diagnostics, URLs, identifiers and server-provided details are not that contract.
    if (code in {"22023", "42501", "28000", "40001", "PT404", "PT409", "P0001"}
            and isinstance(message, str) and re.fullmatch(r"(?:[\u3400-\u9fff0-9 ，。！？、：；（）]|VIP|App|AA){1,120}", message)):
        return ApiError(status, message, code)
    public = {401: "登录已失效，请重新登录", 403: "没有操作权限", 404: "资源不存在",
              409: "数据已变更，请刷新后重试", 429: "操作过于频繁，请稍后再试"}
    return ApiError(status, public.get(status, "请求未被接受"), code)


def webhook_peer(handler):
    proof, _, ip = handler.headers.get("X-Ledger-Rate-Source", "").partition(" ")
    if SERVICE_ROLE_KEY and re.fullmatch("[0-9a-f]{64}", proof) and hmac.compare_digest(proof, RATE_PROOF):
        return str(ipaddress.ip_address(ip))
    return handler.client_address[0]


def rejected_signature(peer):
    now = time.monotonic()
    with invalid_lock:
        while invalid_signatures and next(iter(invalid_signatures.values()))[-1] <= now - 60:
            invalid_signatures.popitem(last=False)
        events = invalid_signatures.get(peer)
        if events is None:
            if len(invalid_signatures) >= 4096:
                return 60
            events = invalid_signatures[peer] = deque()
        while events and events[0] <= now - 60:
            events.popleft()
        if len(events) >= 10:
            return max(1, int(events[0] + 60 - now) + 1)
        events.append(now)
        invalid_signatures.move_to_end(peer)
        return 0


def data_bytes(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()


def require(ok, message):
    if not ok:
        raise ApiError(400, message)


def normalize_real_email(raw):
    require(isinstance(raw, str), "请输入有效的邮箱地址")
    clean = raw.strip().lower()
    if not clean or len(clean) > 254 or any(ch in clean for ch in "\r\n\t "):
        raise ApiError(400, "请输入有效的邮箱地址", "INVALID_EMAIL")
    if not REAL_EMAIL_RE.fullmatch(clean):
        raise ApiError(400, "请输入有效的邮箱地址", "INVALID_EMAIL")
    local, domain = clean.split("@", 1)
    if not (1 <= len(local) <= 64) or local.startswith(".") or local.endswith(".") or ".." in local:
        raise ApiError(400, "请输入有效的邮箱地址", "INVALID_EMAIL")
    if domain == "users.huiming.app" or domain.endswith(".users.huiming.app"):
        raise ApiError(400, "请使用真实邮箱地址", "RESERVED_EMAIL")
    return clean


def email_code_hash(purpose, email, code):
    return hmac.new(
        EMAIL_CODE_HMAC_KEY,
        f"{purpose}:{email}:{code}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def service_rpc(name, **params):
    if not SERVICE_ROLE_KEY:
        raise ApiError(503, "账号服务尚未配置")
    headers = {
        "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
        "apikey": SERVICE_ROLE_KEY,
        "Content-Type": "application/json",
    }
    try:
        request = Request("http://rest:3000/rpc/" + name, data=data_bytes(params), headers=headers, method="POST")
        with urlopen(request, timeout=20) as response:
            raw = response.read(65536)
            return json.loads(raw) if raw else {}
    except HTTPError as exc:
        raise upstream_error(exc) from exc
    except (URLError, TimeoutError) as exc:
        raise ApiError(502, "账号服务暂不可用") from exc


def resend_configured():
    return bool(RESEND_API_KEY and SMTP_FROM and SMTP_FROM != "admin@example.com")


def smtp_configured():
    if EMAIL_PROVIDER == "resend":
        return resend_configured()
    if EMAIL_PROVIDER == "auto" and resend_configured():
        return True
    return bool(
        SMTP_HOST
        and SMTP_HOST != "supabase-mail"
        and SMTP_USER
        and SMTP_USER != "fake_mail_user"
        and SMTP_PASS
        and SMTP_PASS != "fake_mail_password"
        and SMTP_FROM
    )


def build_verification_email(purpose, code, expires_minutes=15):
    brand = SMTP_SENDER_NAME or "77记账"
    action = "重设密码" if purpose == "reset_password" else "邮箱注册"
    subject = f"[{brand}] {action}验证码"
    plain = (
        f"你正在{brand}进行{action}，本次验证码为：{code}\n"
        f"验证码 {expires_minutes} 分钟内有效，请勿向他人泄露。\n"
        f"如非本人操作，请忽略此邮件。"
    )
    safe_brand = html.escape(brand)
    safe_action = html.escape(action)
    safe_code = html.escape(code)
    html_body = (
        "<!doctype html><html><head><meta charset=\"utf-8\"></head>"
        "<body style=\"margin:0;padding:24px;background:#faf4ef;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#2b2523;\">"
        "<div style=\"max-width:460px;margin:0 auto;background:#ffffff;border-radius:18px;border:1px solid #f0e4dc;overflow:hidden;box-shadow:0 8px 24px rgba(173,115,96,0.08);\">"
        f"<div style=\"padding:22px 24px 16px;background:linear-gradient(135deg,#fff5ee,#ffe9df);border-bottom:1px solid #f3e4dc;\">"
        f"<div style=\"font-size:17px;font-weight:700;color:#2b2523;\">{safe_brand}</div>"
        f"<div style=\"margin-top:4px;font-size:13px;color:#7a6c66;\">{safe_action}邮箱验证</div>"
        "</div>"
        "<div style=\"padding:26px 24px 24px;\">"
        f"<p style=\"margin:0 0 14px;font-size:14px;line-height:1.6;color:#4a3f3b;\">你正在进行<strong>{safe_action}</strong>，请在页面中输入以下 6 位验证码：</p>"
        f"<div style=\"margin:16px 0 18px;padding:16px 20px;border-radius:14px;background:#fcf6f2;border:1px solid #f2dfd5;text-align:center;font-size:30px;font-weight:800;letter-spacing:8px;color:#e05642;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;\">{safe_code}</div>"
        f"<p style=\"margin:0 0 6px;font-size:12.5px;line-height:1.6;color:#7a6c66;\">验证码将在 <strong>{expires_minutes} 分钟</strong>后失效，请勿向他人泄露。</p>"
        "<p style=\"margin:0;font-size:12.5px;line-height:1.6;color:#998b85;\">如果这不是你本人的操作，直接忽略本邮件即可。</p>"
        "</div>"
        "</div></body></html>"
    )
    return subject, plain, html_body


def build_smtp_message(to_addr, subject, plain_body, html_body):
    from_domain = SMTP_FROM.rsplit("@", 1)[-1] if "@" in SMTP_FROM else (SMTP_HOST or "localhost")
    msg = EmailMessage()
    msg["From"] = Address(display_name=SMTP_SENDER_NAME or "77记账", addr_spec=SMTP_FROM)
    msg["To"] = Address(addr_spec=to_addr)
    if SMTP_REPLY_TO and "@" in SMTP_REPLY_TO:
        msg["Reply-To"] = Address(addr_spec=SMTP_REPLY_TO)
    msg["Date"] = formatdate(usegmt=True)
    msg["Message-ID"] = make_msgid(domain=from_domain)
    msg["Subject"] = subject
    msg.set_content(plain_body, subtype="plain", charset="utf-8", cte="quoted-printable")
    msg.add_alternative(html_body, subtype="html", charset="utf-8", cte="quoted-printable")
    return msg


def send_resend_email(to_addr, subject, plain_body, html_body):
    brand = (SMTP_SENDER_NAME or "77记账").replace("<", "").replace(">", "")
    payload = {
        "from": f"{brand} <{SMTP_FROM}>",
        "to": [to_addr],
        "subject": subject,
        "text": plain_body,
        "html": html_body,
    }
    if SMTP_REPLY_TO and "@" in SMTP_REPLY_TO:
        payload["reply_to"] = SMTP_REPLY_TO
    headers = {
        "Authorization": f"Bearer {RESEND_API_KEY}",
        "Content-Type": "application/json",
        "User-Agent": "LedgerAppAPI/1.0",
    }
    ctx = ssl.create_default_context()
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    req = Request(RESEND_API_URL, data=data_bytes(payload), headers=headers, method="POST")
    with urlopen(req, timeout=15, context=ctx) as resp:
        res = json.loads(resp.read(65536) or b"{}")
        return f"resend:{res.get('id', 'ok')}"


def send_smtp_email(to_addr, subject, plain_body, html_body):
    if not smtp_configured():
        raise ApiError(503, "邮箱发信服务尚未配置", "EMAIL_NOT_CONFIGURED")
    if EMAIL_PROVIDER == "resend" or (EMAIL_PROVIDER == "auto" and resend_configured()):
        return send_resend_email(to_addr, subject, plain_body, html_body)
    msg = build_smtp_message(to_addr, subject, plain_body, html_body)

    ctx = ssl.create_default_context()
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2

    server = None
    try:
        if SMTP_USE_TLS and SMTP_PORT == 465:
            server = smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=15, context=ctx)
            server.ehlo()
        else:
            server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15)
            server.ehlo()
            if SMTP_USE_TLS or server.has_extn("starttls"):
                server.starttls(context=ctx)
                server.ehlo()
        server.login(SMTP_USER, SMTP_PASS)
        refused = server.send_message(msg, from_addr=SMTP_FROM, to_addrs=[to_addr])
        if refused:
            raise smtplib.SMTPRecipientsRefused(refused)
        try:
            server.quit()
        except smtplib.SMTPException:
            pass
    finally:
        if server is not None:
            try:
                server.close()
            except Exception:
                pass
    return msg["Message-ID"]


def gotrue_request(route, payload, admin=False):
    if admin:
        if not SERVICE_ROLE_KEY:
            raise ApiError(503, "账号服务尚未配置")
        headers = {
            "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
            "apikey": SERVICE_ROLE_KEY,
            "Content-Type": "application/json",
        }
    else:
        headers = {
            "apikey": ANON,
            "Content-Type": "application/json",
        }
    try:
        req = Request("http://auth:9999" + route, data=data_bytes(payload), headers=headers, method="POST")
        with urlopen(req, timeout=20) as resp:
            return json.loads(resp.read(65536))
    except HTTPError as exc:
        body = {}
        try:
            body = json.loads(exc.read(65536))
        except Exception:
            pass
        code = str(body.get("error_code") or body.get("code") or "")
        msg = str(body.get("msg") or body.get("message") or body.get("error_description") or "")
        low = (code + " " + msg).lower()
        if "email_exists" in low or "already been registered" in low or "already exists" in low:
            raise ApiError(409, "该邮箱已注册，请直接登录", "email_exists") from exc
        if "weak_password" in low or "password" in low and "short" in low:
            raise ApiError(400, "密码至少需要 7 位", "weak_password") from exc
        if "invalid_credentials" in low or "invalid login credentials" in low:
            raise ApiError(401, "邮箱或密码错误", "invalid_credentials") from exc
        if exc.code >= 500:
            raise ApiError(502, "账号服务暂不可用") from exc
        raise ApiError(400, "账号请求失败，请稍后重试", code or None) from exc
    except (URLError, TimeoutError) as exc:
        raise ApiError(502, "账号服务暂不可用") from exc


class Ledger:
    def __init__(self, token):
        if not token.startswith("Bearer ") or len(token) > 8192:
            raise ApiError(401, "请先登录")
        self.token = token
        self._user = None

    def request(self, service, route, method="GET", data=None, mime="application/json", upsert=False, limit=MAX_TOTAL):
        headers = {"Authorization": self.token, "apikey": ANON, "Content-Type": mime}
        if upsert:
            headers["x-upsert"] = "true"
        try:
            request = Request(service + route, data=data, headers=headers, method=method)
            with urlopen(request, timeout=45) as response:
                body = response.read(limit + 1)
                require(len(body) <= limit, "数据超过容量限制")
                return body
        except HTTPError as exc:
            raise upstream_error(exc) from exc
        except (URLError, TimeoutError) as exc:
            raise ApiError(502, "账本服务暂不可用") from exc

    def rpc(self, name, **params):
        return json.loads(self.request("http://rest:3000", "/rpc/" + name, "POST", data_bytes(params)))

    def user(self):
        if self._user is None:
            if not self.rpc("ledger_user_enabled"):
                raise ApiError(403, "账号已停用或登录已失效")
            user = json.loads(self.request("http://auth:9999", "/user"))["id"]
            require(re.fullmatch(UUID, user), "用户标识无效")
            self._user = user
        return self._user

    def media_path(self, bucket, key):
        return f"{bucket}/{self.user()}/{key}"

    def upload_sign(self, key):
        require(isinstance(key, str) and re.fullmatch(PHOTO, key), "留念照标识无效")
        path = "/object/upload/sign/" + self.media_path("wish-photos", key)
        signed = json.loads(self.request("http://storage:5000", path, "POST", b"{}", upsert=True))
        return {"object_key": key, "upload_url": f"{PUBLIC_URL}/storage/v1{path}?token={quote(signed['token'], safe='')}"}

    def thumb(self, key):
        require(re.fullmatch(PHOTO, key), "留念照标识无效")
        path = "/object/sign/" + self.media_path("wish-photos", key)
        signed = json.loads(self.request("http://storage:5000", path, "POST",
            data_bytes({"expiresIn": 300, "transform": {"width": 320, "height": 320, "resize": "cover"}})))["signedURL"]
        require(signed.startswith("/render/image/sign/"), "缩略图签名无效")
        return PUBLIC_URL + "/storage/v1" + signed

    def get_media(self, bucket, key, limit):
        return self.request("http://storage:5000", "/object/authenticated/" + self.media_path(bucket, key), limit=limit)

    def put_media(self, bucket, key, data):
        if data.startswith(b"\xff\xd8"):
            mime = "image/jpeg"
        elif bucket == "ledger-media" and data.startswith(b"\x89PNG\r\n\x1a\n"):
            mime = "image/png"
        elif bucket == "ledger-media" and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
            mime = "image/webp"
        else:
            raise ApiError(400, "备份图片格式无效")
        path = self.media_path(bucket,key)
        if bucket=="wish-photos":
            url = "/object/upload/sign/" + path
            signed = json.loads(self.request("http://storage:5000",url,"POST",b"{}",upsert=True))
            self.request("http://storage:5000",url + "?token=" + quote(signed["token"],safe=""),"PUT",data,mime)
        else:
            self.request("http://storage:5000", "/object/" + path, "POST", data, mime, upsert=True)


def export_backup(ledger, destination):
    snapshot = ledger.rpc("ledger_backup_snapshot")
    parts = {}
    for item in snapshot["items"]:
        parts.setdefault(item["kind"], []).append({"key": item["key"], "data": item["data"]})
    rows = [row["data"] for row in parts.get("record", [])]
    histories = {row["record"]["uid"]: row["history"] for row in rows}
    icons = {row["record"]["uid"]: row["icon"] for row in rows if row["icon"]}
    categories = {"expense": [], "income": []}
    for row in parts.get("category", []):
        categories[row["data"]["direction"].lower()].append(row["data"]["name"])
    manifest = {
        "format": "simple-ledger-archive", "version": 2, "schema_version": 2,
        "includes_wishes": True, "includes_payment_plans": True, "merchantIcons": icons,
        "ledger": {"format": "simple-ledger", "version": 3, "channels": {"ocr": False},
            "records": [row["record"] for row in rows], "accounts": [row["data"] for row in parts.get("account", [])],
            "customCategories": categories, "histories": histories}
    }
    wishes = parts.get("savings_goal", [])
    movements = parts.get("savings_movement", [])
    docs = {"manifest.json": manifest, "wishes.json": wishes, "wish_records.json": movements,
        "payment_plans.json": {"plans": parts.get("payment_plan", []), "occurrences": parts.get("payment_paid", [])},
        "account_snapshots.json": parts.get("account_snapshot", []),
        "ledger_books.json": parts.get("ledger_book", []),
        "merchant_rules.json": parts.get("merchant_rule", []),
        "monthly_budgets.json": parts.get("monthly_budget", []),
        "installment_plans.json": parts.get("installment_plan", []),
        "credit_card_cycles.json": parts.get("credit_card_cycle", []),
        "user_milestones.json": parts.get("user_milestone", []),
        "subcategories.json": parts.get("subcategory", [])}
    assets = set(icons.values()) | {h["asset"] for entries in histories.values() for h in entries if h.get("asset")}
    photos = {w["data"]["memorialPhotoKey"] for w in wishes if w["data"].get("memorialPhotoKey")}
    require(len(assets) + len(photos) <= 100000, "备份图片数量过多")
    with zipfile.ZipFile(destination, "w", zipfile.ZIP_DEFLATED) as archive:
        total = 0
        def write(name, data, limit):
            nonlocal total
            total += len(data)
            require(len(data) <= limit and total <= MAX_TOTAL, "备份超过容量限制")
            archive.writestr(name, data)
        for name, value in docs.items():
            write(name, data_bytes(value), MAX_DOCUMENT)
        for key in sorted(assets):
            data = ledger.get_media("ledger-media", key, MAX_MEDIA)
            require(hashlib.sha256(data).hexdigest() == key, "账单图片已损坏")
            write("images/" + key + ".bin", data, MAX_MEDIA)
        for key in sorted(photos):
            data = ledger.get_media("wish-photos", key, MAX_PHOTO)
            require(hashlib.sha256(data).hexdigest() + ".jpg" == key, "留念照已损坏")
            write("wish_photos/" + key, data, MAX_PHOTO)


def ledger_items(doc, icons, media):
    require(doc.get("format") == "simple-ledger" and doc.get("version") in (1, 2, 3), "备份账本格式无效")
    histories = doc.get("histories", {})
    rows = []
    refs = set()
    for bill in doc["records"]:
        bill.setdefault("identities", [])
        history = histories.get(bill["uid"], [])
        if not history and bill["state"] == "POSTED":
            refund = bill.get("refund") or {}
            historical_refund = refund.get("refundedCents", 0)
            kind = "payment" if not historical_refund else "partial_refund" if bill["amount"] else "full_refund"
            history = [{"sequence": 1, "at": bill["receivedAt"], "kind": kind, "amountCents": bill["amount"],
                "refundedCents": historical_refund, "rawText": bill["text"], "refundMode": "cumulative",
                "refundId": None, "refundAmountCents": None, "asset": None}]
        for entry in history:
            inline = entry.pop("image", None)
            if inline is not None:
                require(media is not None and not entry.get("asset"), "无效的内嵌图片")
                image = base64.b64decode(inline, validate=True)
                require(0 < len(image) <= MAX_MEDIA, "备份图片大小无效")
                key = hashlib.sha256(image).hexdigest()
                media[key] = image
                entry["asset"] = key
            else:
                entry.setdefault("asset", None)
            entry.setdefault("refundMode","cumulative")
            entry.setdefault("refundId",None)
            entry.setdefault("refundAmountCents",None)
            if entry["asset"]:
                refs.add(entry["asset"])
        icon = icons.get(bill["uid"])
        if icon:
            refs.add(icon)
        rows.append({"kind": "record", "key": bill["uid"], "data": {
            "record": bill, "history": history, "icon": icon, "duplicateUid": None}})
    for account in doc.get("accounts", []):
        rows.append({"kind": "account", "key": account["uid"], "data": account})
    for direction, names in doc.get("customCategories", {}).items():
        require(direction in ("expense","income"), "备份账单分类无效")
        for name in names:
            rows.append({"kind": "category", "key": direction.upper() + ":" + name, "data": {
                "name": name, "direction": direction.upper()}})
    return rows, refs


def restore_backup(ledger, source):
    signature = source.read(4)
    source.seek(0)
    if signature != b"PK\x03\x04":
        data = source.read(16 * 1024 * 1024 + 1)
        require(len(data) <= 16 * 1024 * 1024, "旧备份超过容量限制")
        media = {}
        items, refs = ledger_items(json.loads(data), {}, media)
        require(refs == media.keys(), "备份图片不完整")
        for key, data in media.items():
            ledger.put_media("ledger-media", key, data)
        return ledger.rpc("ledger_backup_merge", p_items=items)
    with zipfile.ZipFile(source) as archive:
        infos = archive.infolist()
        names = {entry.filename for entry in infos}
        require(len(names) == len(infos) <= 100001 + len(PLAN_FILES) and "manifest.json" in names, "备份文件重复或缺少清单")
        require(sum(entry.file_size for entry in infos) <= MAX_TOTAL, "备份超过容量限制")
        bill_media, wish_media = set(), set()
        for entry in infos:
            filename = entry.filename
            if filename == "manifest.json" or filename in PLAN_FILES:
                limit = MAX_DOCUMENT
            elif re.fullmatch(rf"images/{HASH}\.bin", filename):
                limit = MAX_MEDIA
                bill_media.add(filename[7:-4])
            elif re.fullmatch(rf"wish_photos/{PHOTO}", filename):
                limit = MAX_PHOTO
                wish_media.add(filename[12:])
            else:
                raise ApiError(400, "备份包含不支持的文件")
            require(entry.file_size <= limit, "备份超过容量限制")
        manifest = json.loads(archive.read("manifest.json"))
        version = manifest.get("version")
        require(manifest.get("format") == "simple-ledger-archive" and version in (1, 2), "备份版本不支持")
        items, refs = ledger_items(manifest["ledger"], manifest["merchantIcons"], None)
        require(refs == bill_media, "备份账单图片不完整")
        photos = set()
        if version == 2:
            require(manifest.get("schema_version") == 2 and manifest.get("includes_wishes") is True
                and manifest.get("includes_payment_plans") is True and REQUIRED_PLAN_FILES <= names, "备份计划文件不完整")
            payment = json.loads(archive.read("payment_plans.json"))
            snapshots = json.loads(archive.read("account_snapshots.json")) if "account_snapshots.json" in names else []
            books = json.loads(archive.read("ledger_books.json")) if "ledger_books.json" in names else []
            merchant_rules = json.loads(archive.read("merchant_rules.json")) if "merchant_rules.json" in names else []
            monthly_budgets = json.loads(archive.read("monthly_budgets.json")) if "monthly_budgets.json" in names else []
            installment_plans = json.loads(archive.read("installment_plans.json")) if "installment_plans.json" in names else []
            credit_card_cycles = json.loads(archive.read("credit_card_cycles.json")) if "credit_card_cycles.json" in names else []
            user_milestones = json.loads(archive.read("user_milestones.json")) if "user_milestones.json" in names else []
            subcategories = json.loads(archive.read("subcategories.json")) if "subcategories.json" in names else []
            for kind, entries in (("ledger_book", books), ("savings_goal", json.loads(archive.read("wishes.json"))),
                    ("savings_movement", json.loads(archive.read("wish_records.json"))),
                    ("payment_plan", payment["plans"]), ("payment_paid", payment["occurrences"]),
                    ("account_snapshot", snapshots), ("merchant_rule", merchant_rules),
                    ("monthly_budget", monthly_budgets), ("installment_plan", installment_plans),
                    ("credit_card_cycle", credit_card_cycles), ("user_milestone", user_milestones),
                    ("subcategory", subcategories)):
                for entry in entries:
                    items.append({"kind": kind, "key": entry["key"], "data": entry["data"]})
                    if kind == "savings_goal" and entry["data"]["memorialPhotoKey"]:
                        photos.add(entry["data"]["memorialPhotoKey"])
        else:
            require(not PLAN_FILES.intersection(names), "备份版本与内容不一致")
        require(photos == wish_media, "备份留念照不完整")
        for key in sorted(bill_media):
            data = archive.read("images/" + key + ".bin")
            require(hashlib.sha256(data).hexdigest() == key, "账单图片校验失败")
            ledger.put_media("ledger-media", key, data)
        for key in sorted(wish_media):
            data = archive.read("wish_photos/" + key)
            require(hashlib.sha256(data).hexdigest() + ".jpg" == key, "留念照校验失败")
            ledger.put_media("wish-photos", key, data)
        return ledger.rpc("ledger_backup_merge", p_items=items)


class Handler(BaseHTTPRequestHandler):
    server_version = "LedgerAppAPI"
    def json(self, status, data, retry_after=None):
        payload = data_bytes(data)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        if retry_after is not None:
            self.send_header("Retry-After", str(retry_after))
        self.end_headers()
        self.wfile.write(payload)

    def body(self, limit):
        size = int(self.headers.get("Content-Length", "0"))
        require(0 <= size <= limit, "请求体超过容量限制")
        return size

    def payload(self):
        result = json.loads(self.rfile.read(self.body(8192)))
        require(isinstance(result, dict), "请求字段无效")
        return result

    def bytes_response(self, status, content_type, body, cache_control="no-cache"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache_control)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'")
        self.end_headers()
        self.wfile.write(body)

    def serve_pwa(self, req_path, raw_query=""):
        if req_path == "/pwa":
            location = "/pwa/" + (f"?{raw_query}" if raw_query else "")
            self.send_response(302)
            self.send_header("Location", location)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        rel = req_path[len("/pwa/"):]
        if rel == "":
            rel = "index.html"
        if rel == "config.json":
            return self.bytes_response(200, "application/json; charset=utf-8",
                data_bytes({"supabaseUrl": PUBLIC_URL, "anonKey": ANON}), "no-store")
        if ".." in rel or "\\" in rel or rel.startswith("/"):
            raise ApiError(404, "资源不存在")
        target = os.path.realpath(os.path.join(PWA_ROOT, rel))
        if not target.startswith(PWA_ROOT + os.sep) or not os.path.isfile(target):
            raise ApiError(404, "资源不存在")
        _, ext = os.path.splitext(target)
        mime = PWA_MIMES.get(ext.lower())
        if not mime:
            raise ApiError(404, "不支持的资源类型")
        with open(target, "rb") as f:
            data = f.read()
        cache = "no-store" if ext in (".html", ".webmanifest") or rel == "sw.js" else "public, max-age=300"
        return self.bytes_response(200, mime, data, cache)

    def serve_theme_pack(self, req_path):
        rel = req_path[len("/api/v1/theme-packs/"):]
        if not THEME_PACK_FILE_RE.fullmatch(rel):
            raise ApiError(404, "主题包不存在", "THEME_PACK_NOT_FOUND")
        target = os.path.realpath(os.path.join(THEME_PACKS_ROOT, rel))
        if not target.startswith(THEME_PACKS_ROOT + os.sep) or not os.path.isfile(target):
            raise ApiError(404, "主题包不存在", "THEME_PACK_NOT_FOUND")
        stat = os.stat(target)
        etag = f'"{stat.st_size:x}-{int(stat.st_mtime):x}"'
        if (self.headers.get("If-None-Match") or "").strip() == etag:
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        mime = "application/json; charset=utf-8" if rel.endswith(".json") else "application/zip"
        cache = "public, max-age=300" if rel.endswith(".json") else "public, max-age=86400"
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(stat.st_size))
        self.send_header("Cache-Control", cache)
        self.send_header("ETag", etag)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command == "HEAD":
            return
        with open(target, "rb") as f:
            shutil.copyfileobj(f, self.wfile, 256 * 1024)

    def handle_vip_webhook(self):
        if not VIP_WEBHOOK_SECRET:
            raise ApiError(503, "发卡回调尚未启用")
        if not SERVICE_ROLE_KEY:
            raise ApiError(503, "服务密钥未配置")
        size = self.body(16384)
        raw = self.rfile.read(size)
        sent_sig = (self.headers.get("X-Webhook-Signature") or "").strip().lower()
        expected_sig = "sha256=" + hmac.new(VIP_WEBHOOK_SECRET.encode("utf-8"), raw, hashlib.sha256).hexdigest()
        if not re.fullmatch(r"sha256=[0-9a-f]{64}", sent_sig) or not hmac.compare_digest(sent_sig, expected_sig):
            wait = rejected_signature(webhook_peer(self))
            if wait:
                return self.json(429, {"message": "回调请求过于频繁，请稍后再试", "code": None}, wait)
            raise ApiError(401, "回调签名校验失败")
        payload = json.loads(raw.decode("utf-8"))
        require(isinstance(payload, dict), "回调数据无效")
        order_id = payload.get("order_id") if "order_id" in payload else payload.get("orderId")
        ident = (
            payload.get("email")
            if payload.get("email") is not None
            else (payload.get("account") if payload.get("account") is not None else payload.get("username"))
        )
        plan_code = payload.get("plan_code") if "plan_code" in payload else payload.get("planCode")
        provider = payload.get("provider", "webhook")
        require(isinstance(order_id, str) and order_id.strip(), "缺少订单号")
        require(isinstance(ident, str) and ident.strip(), "缺少充值账号（注册邮箱或用户名）")
        require(isinstance(plan_code, str) and plan_code.strip(), "缺少套餐代码")
        require(isinstance(provider, str), "来源标识无效")
        headers = {
            "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
            "apikey": SERVICE_ROLE_KEY,
            "Content-Type": "application/json",
        }
        rpc_body = data_bytes({
            "p_order_id": order_id.strip(),
            "p_username": ident.strip(),
            "p_plan_code": plan_code.strip(),
            "p_provider": provider.strip() or "webhook",
        })
        try:
            request = Request("http://rest:3000/rpc/ledger_webhook_grant_vip", data=rpc_body, headers=headers, method="POST")
            with urlopen(request, timeout=20) as response:
                return self.json(200, json.loads(response.read(65536)))
        except HTTPError as exc:
            raise upstream_error(exc) from exc
        except (URLError, TimeoutError) as exc:
            raise ApiError(502, "账本服务暂不可用") from exc

    def handle_account_delete(self):
        if not SERVICE_ROLE_KEY:
            raise ApiError(503, "账号服务尚未配置")
        auth_header = self.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer ") or len(auth_header) > 8192:
            raise ApiError(401, "请先登录账号", "UNAUTHORIZED")
        try:
            user_req = Request(
                "http://auth:9999/user",
                headers={"Authorization": auth_header, "apikey": ANON},
                method="GET",
            )
            with urlopen(user_req, timeout=15) as resp:
                user_doc = json.loads(resp.read(65536))
        except HTTPError as exc:
            if exc.code in (401, 403):
                raise ApiError(401, "登录已失效，请重新登录后再试", "UNAUTHORIZED") from exc
            raise ApiError(502, "账号服务暂不可用") from exc
        except (URLError, TimeoutError) as exc:
            raise ApiError(502, "账号服务暂不可用") from exc

        user_id = str(user_doc.get("id") or "")
        require(re.fullmatch(UUID, user_id) is not None, "用户标识无效")
        body = self.payload()
        password = body.get("password")
        require(isinstance(password, str) and 1 <= len(password) <= 128, "请输入当前登录密码以确认注销")

        prep = service_rpc("ledger_auth_prepare_account_delete", p_user=user_id, p_password=password)
        if not prep.get("ok"):
            err_code = prep.get("code")
            msg = prep.get("error") or "无法注销账号，请稍后重试"
            if err_code == "WRONG_PASSWORD":
                return self.json(401, {"message": msg, "code": "wrong_password"})
            if err_code == "ADMIN_FORBIDDEN":
                return self.json(403, {"message": msg, "code": "admin_forbidden"})
            if err_code == "NOT_FOUND":
                return self.json(404, {"message": msg, "code": "account_not_found"})
            return self.json(400, {"message": msg, "code": (err_code or "bad_request").lower()})

        service_headers = {
            "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
            "apikey": SERVICE_ROLE_KEY,
        }
        for item in prep.get("mediaObjects") or []:
            bucket = item.get("bucket")
            name = item.get("name")
            if not bucket or not name:
                continue
            del_url = f"http://storage:5000/object/{quote(bucket, safe='')}/{quote(name, safe='/')}"
            try:
                with urlopen(Request(del_url, headers=service_headers, method="DELETE"), timeout=20):
                    pass
            except HTTPError as exc:
                if exc.code != 404:
                    self.log_error("Storage delete warning bucket=%s code=%s", bucket, exc.code)
            except Exception:
                pass

        try:
            del_user_req = Request(
                f"http://auth:9999/admin/users/{user_id}",
                data=data_bytes({"should_soft_delete": False}),
                headers={**service_headers, "Content-Type": "application/json"},
                method="DELETE",
            )
            with urlopen(del_user_req, timeout=20):
                pass
        except HTTPError as exc:
            if exc.code != 404:
                raise ApiError(502, "账号注销暂未完成，请稍后重试", "DELETE_FAILED") from exc
        except (URLError, TimeoutError) as exc:
            raise ApiError(502, "账号服务暂不可用") from exc

        try:
            service_rpc("ledger_auth_finalize_account_delete", p_user=user_id, p_email=prep.get("email"))
        except Exception:
            pass

        return self.json(200, {"ok": True, "message": "云端账号与同步数据已永久注销"})

    def require_anon_apikey(self):
        sent = (self.headers.get("apikey") or "").strip()
        if not sent or not hmac.compare_digest(sent, ANON):
            raise ApiError(401, "缺少有效的应用访问密钥", "INVALID_APIKEY")

    def handle_email_send_code(self):
        self.require_anon_apikey()
        if not smtp_configured():
            raise ApiError(503, "邮箱验证码服务暂未配置，请联系管理员", "EMAIL_NOT_CONFIGURED")
        body = self.payload()
        email = normalize_real_email(body.get("email"))
        purpose = str(body.get("purpose") or "register").strip().lower()
        require(purpose in ("register", "reset_password"), "验证码用途无效")
        code = f"{secrets.randbelow(1_000_000):06d}"
        digest = email_code_hash(purpose, email, code)
        peer = webhook_peer(self)
        prep = service_rpc(
            "ledger_auth_prepare_email_code",
            p_email=email,
            p_purpose=purpose,
            p_code_hash=digest,
            p_ip=peer,
        )
        if not prep.get("ok"):
            err_code = prep.get("code")
            msg = prep.get("error") or "无法发送验证码，请稍后重试"
            retry_after = prep.get("retryAfter")
            if err_code == "EMAIL_EXISTS":
                return self.json(409, {"message": msg, "code": "email_exists"})
            if err_code == "EMAIL_NOT_FOUND":
                return self.json(404, {"message": msg, "code": "email_not_found"})
            if err_code == "USER_DISABLED":
                return self.json(403, {"message": msg, "code": "user_disabled"})
            if err_code in ("COOLDOWN", "RATE_LIMITED"):
                return self.json(429, {"message": msg, "code": err_code.lower(), "retryAfter": retry_after}, retry_after)
            return self.json(400, {"message": msg, "code": (err_code or "bad_request").lower()})
        expires_minutes = int(prep.get("expiresMinutes") or 15)
        subject, plain, html_body = build_verification_email(purpose, code, expires_minutes)
        try:
            msg_id = send_smtp_email(email, subject, plain, html_body)
            self.log_message("SMTP sent purpose=%s domain=%s msgid=%s", purpose, email.rsplit("@", 1)[-1], msg_id)
        except Exception as exc:
            self.log_error("SMTP send failed for purpose=%s: %s: %s", purpose, type(exc).__name__, str(exc)[:160])
            try:
                service_rpc("ledger_auth_rollback_email_code", p_code_id=prep.get("codeId"))
            except Exception:
                pass
            raise ApiError(503, "验证码邮件发送失败，请稍后重试", "SMTP_SEND_FAILED") from exc
        return self.json(200, {
            "ok": True,
            "email": email,
            "countdown": int(prep.get("countdown") or 60),
            "expiresMinutes": expires_minutes,
            "message": "验证码已发送，请查收邮箱",
        })

    def handle_email_register(self):
        self.require_anon_apikey()
        body = self.payload()
        email = normalize_real_email(body.get("email"))
        code = str(body.get("code") or "").strip()
        password = body.get("password")
        require(SIX_DIGIT_CODE_RE.fullmatch(code) is not None, "请输入 6 位数字验证码")
        require(isinstance(password, str) and 7 <= len(password) <= 128, "密码需为 7 至 128 位")
        verify = service_rpc(
            "ledger_auth_verify_email_code",
            p_email=email,
            p_purpose="register",
            p_code_hash=email_code_hash("register", email, code),
        )
        if not verify.get("ok"):
            err_code = verify.get("code")
            msg = verify.get("error") or "验证码无效或已过期"
            if err_code == "EMAIL_EXISTS":
                return self.json(409, {"message": msg, "code": "email_exists"})
            if err_code == "MAX_ATTEMPTS":
                return self.json(429, {"message": msg, "code": "verify_code_max_attempts"})
            return self.json(400, {"message": msg, "code": "invalid_verify_code"})
        gotrue_request(
            "/admin/users",
            {"email": email, "password": password, "email_confirm": True},
            admin=True,
        )
        session = gotrue_request(
            "/token?grant_type=password",
            {"email": email, "password": password},
            admin=False,
        )
        return self.json(200, session)

    def handle_email_reset_password(self):
        self.require_anon_apikey()
        body = self.payload()
        email = normalize_real_email(body.get("email"))
        code = str(body.get("code") or "").strip()
        new_password = body.get("newPassword") if "newPassword" in body else body.get("new_password")
        require(SIX_DIGIT_CODE_RE.fullmatch(code) is not None, "请输入 6 位数字验证码")
        require(isinstance(new_password, str) and 7 <= len(new_password) <= 128, "新密码需为 7 至 128 位")
        result = service_rpc(
            "ledger_auth_reset_password_by_email",
            p_email=email,
            p_code_hash=email_code_hash("reset_password", email, code),
            p_new_password=new_password,
        )
        if not result.get("ok"):
            err_code = result.get("code")
            msg = result.get("error") or "重设密码失败，请核对验证码后重试"
            if err_code == "EMAIL_NOT_FOUND":
                return self.json(404, {"message": msg, "code": "email_not_found"})
            if err_code == "USER_DISABLED":
                return self.json(403, {"message": msg, "code": "user_disabled"})
            if err_code == "MAX_ATTEMPTS":
                return self.json(429, {"message": msg, "code": "verify_code_max_attempts"})
            return self.json(400, {"message": msg, "code": (err_code or "invalid_verify_code").lower()})
        return self.json(200, {"ok": True, "email": email, "message": "密码已重设"})

    def dispatch(self):
        path = urlsplit(self.path)
        if self.command == "GET" and path.path == "/api/v1/health":
            return self.json(200, {"ok": True})
        if self.command in ("GET", "HEAD") and path.path.startswith("/api/v1/theme-packs/"):
            return self.serve_theme_pack(path.path)
        if self.command == "GET" and (path.path == "/pwa" or path.path.startswith("/pwa/")):
            return self.serve_pwa(path.path, path.query)
        if self.command == "POST" and path.path == "/api/v1/webhooks/vip-grant":
            return self.handle_vip_webhook()
        if self.command == "POST" and path.path == "/api/v1/auth/email/send-code":
            return self.handle_email_send_code()
        if self.command == "POST" and path.path == "/api/v1/auth/email/register":
            return self.handle_email_register()
        if self.command == "POST" and path.path == "/api/v1/auth/email/reset-password":
            return self.handle_email_reset_password()
        if self.command == "POST" and path.path == "/api/v1/auth/account/delete":
            return self.handle_account_delete()
        ledger = Ledger(self.headers.get("Authorization", ""))
        query = {k: v[0] for k,v in parse_qs(path.query).items()}
        if self.command == "GET":
            if path.path == "/api/v1/plans/overview":
                month = query.get("month","")
                require(re.fullmatch(r"(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])",month), "计划月份无效")
                return self.json(200, ledger.rpc("ledger_plans_overview",p_month=month))
            if path.path == "/api/v1/assets/overview":
                return self.json(200, ledger.rpc("ledger_assets_overview"))
            if path.path == "/api/v1/wishes/archive":
                params = {"p_filter":query.get("filter","ALL")}
                if "cursor" in query:
                    at,key = query["cursor"].split(":",1)
                    require(at.isdigit() and re.fullmatch(UUID,key),"归档游标无效")
                    params.update(p_before=int(at),p_before_id=key)
                data = ledger.rpc("ledger_wishes_archive",**params)
                for row in data["items"]:
                    key = row.get("memorial_photo_key")
                    row["memorial_photo_thumb_url"] = ledger.thumb(key) if key is not None else None
                last = data["items"][-1] if data["has_more"] else None
                data["next_cursor"] = f"{last['archived_at']}:{last['id']}" if last else None
                return self.json(200, data)
            if path.path == "/api/v1/backups/export":
                with tempfile.TemporaryFile() as archive:
                    export_backup(ledger,archive)
                    size=archive.tell()
                    archive.seek(0)
                    self.send_response(200)
                    self.send_header("Content-Type","application/zip")
                    self.send_header("Cache-Control","no-store")
                    self.send_header("Content-Disposition",'attachment; filename="77-ledger.zip"')
                    self.send_header("Content-Length",str(size))
                    self.end_headers()
                    shutil.copyfileobj(archive,self.wfile)
                return
        if self.command == "POST":
            if path.path == "/api/v1/wishes/photo-upload":
                return self.json(200, ledger.upload_sign(self.payload().get("memorial_photo_key")))
            if path.path == "/api/v1/backups/restore":
                ledger.user()
                remaining=self.body(MAX_ARCHIVE)
                with tempfile.TemporaryFile() as archive:
                    while remaining:
                        data=self.rfile.read(min(1024*1024,remaining))
                        require(data,"备份文件不完整")
                        archive.write(data)
                        remaining-=len(data)
                    archive.seek(0)
                    return self.json(200, restore_backup(ledger,archive))
            match = re.fullmatch(rf"/api/v1/wishes/({UUID})/(fulfill|terminate)",path.path)
            if match:
                wish,action=match.groups()
                payload=self.payload()
                request=payload.pop("idempotency_key",None) if action=="fulfill" else str(uuid.uuid4())
                require(isinstance(request,str) and re.fullmatch(UUID,request),"幂等标识无效")
                return self.json(200,ledger.rpc("ledger_wish_action",p_request_id=request,p_wish_id=wish,p_action=action,p_payload=payload))
        if self.command in ("PATCH","DELETE"):
            match=re.fullmatch(rf"/api/v1/wishes/({UUID})/records/({UUID})",path.path)
            if match:
                wish,record=match.groups()
                payload=self.payload() if self.command=="PATCH" else {}
                payload["record_id"]=record
                action="edit_record" if self.command=="PATCH" else "delete_record"
                return self.json(200,ledger.rpc("ledger_wish_action",p_request_id=str(uuid.uuid4()),p_wish_id=wish,p_action=action,p_payload=payload))
        raise ApiError(404,"入口不存在")

    def handle_request(self):
        try:
            self.dispatch()
        except ApiError as exc:
            self.json(exc.status,{"message":str(exc),"code":exc.code})
        except (ValueError, KeyError, TypeError, zipfile.BadZipFile, binascii.Error):
            self.json(400,{"message":"请求或备份格式无效"})
        except (BrokenPipeError,ConnectionResetError):
            return
        except Exception as exc:
            self.log_error("Unexpected handler failure: %s", type(exc).__name__)
            self.json(500, {"message": "账本服务暂不可用", "code": None})

    do_GET = do_HEAD = do_POST = do_PATCH = do_DELETE = handle_request


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0",8080),Handler).serve_forever()
