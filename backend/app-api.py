"""Bearer-authenticated App routes over the existing Supabase ledger."""
import base64
import binascii
import hashlib
import json
import os
import re
import shutil
import tempfile
import uuid
import zipfile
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
}
PUBLIC_URL = os.environ["SUPABASE_PUBLIC_URL"].rstrip("/")
ANON = os.environ["ANON_KEY"]


class ApiError(Exception):
    def __init__(self, status, message, code=None):
        super().__init__(message)
        self.status, self.code = status, code


def data_bytes(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()


def require(ok, message):
    if not ok:
        raise ApiError(400, message)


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
            body = json.loads(exc.read(65536) or b"{}")
            status = int(body.get("statusCode", exc.code))
            raise ApiError(status, body.get("message", body.get("msg", "请求失败")), body.get("code")) from exc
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
        "credit_card_cycles.json": parts.get("credit_card_cycle", [])}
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
        require(len(names) == len(infos) <= 100005 and "manifest.json" in names, "备份文件重复或缺少清单")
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
            for kind, entries in (("ledger_book", books), ("savings_goal", json.loads(archive.read("wishes.json"))),
                    ("savings_movement", json.loads(archive.read("wish_records.json"))),
                    ("payment_plan", payment["plans"]), ("payment_paid", payment["occurrences"]),
                    ("account_snapshot", snapshots), ("merchant_rule", merchant_rules),
                    ("monthly_budget", monthly_budgets), ("installment_plan", installment_plans),
                    ("credit_card_cycle", credit_card_cycles)):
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
    def json(self, status, data):
        payload = data_bytes(data)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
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

    def dispatch(self):
        path = urlsplit(self.path)
        if self.command == "GET" and path.path == "/api/v1/health":
            return self.json(200, {"ok": True})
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

    do_GET = do_POST = do_PATCH = do_DELETE = handle_request


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0",8080),Handler).serve_forever()
