"""Verify the packaged release, independently of the packer's cipher implementation."""
import argparse
import base64
from hashlib import sha256
import hmac
from html.parser import HTMLParser
import json
from pathlib import Path
import posixpath
import struct
import subprocess
from urllib.parse import urlsplit
from zipfile import ZipFile

from Crypto.Cipher import ChaCha20

ROOT = Path(__file__).resolve().parents[1]


def require(ok, message):
    if not ok:
        raise ValueError(message)


class Entry(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = set()
        self.links = []

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag)
        attr = dict(attrs)
        if tag in ('script', 'link'):
            path = attr.get('src') or attr.get('href')
            if path:
                self.links.append(urlsplit(path).path)


def validate_elf(data, secrets):
    require(data[:6] == b'\x7fELF\x02\x01' and struct.unpack_from('<H', data, 18)[0] == 183,
            'Expected little-endian ARM64 ELF64')
    ph, sh = struct.unpack_from('<QQ', data, 32)
    psize, pnum, ssize, snum = struct.unpack_from('<HHHH', data, 54)
    align = [struct.unpack_from('<Q', data, ph+i*psize+48)[0] for i in range(pnum)
             if struct.unpack_from('<I', data, ph+i*psize)[0] == 1]
    require(align and min(align) >= 16384, 'PT_LOAD alignment below 16 KB')
    require(snum and all(struct.unpack_from('<I', data, sh+i*ssize+4)[0] != 2 for i in range(snum)),
            'ELF has an unstripped symbol table')
    require(not any(s in data for key in secrets for s in (key, key.hex().encode(), base64.b64encode(key))),
            'Unmasked key in ELF')
    require(not any(word in data.lower() for word in (b'frida', b'tracerpid')), 'Unexpected plaintext guard markers in ELF')
    return align


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk', type=Path)
    args = parser.parse_args()
    proof = json.loads((ROOT / 'app/build/intermediates/ledgerProtection/release/plain-sha256.json').read_text())
    material = (ROOT / '.gradle/ledger-security/asset-material.bin').read_bytes()
    require(len(material) == 64, 'Invalid build material')
    master_key = bytes(a ^ b for a, b in zip(material[:32], material[32:]))
    key, nonce_key, seal_key = [hmac.digest(master_key, label, 'sha256') for label in
                                (b'77L-CIPHER-V2', b'77L-NONCE-V2', b'77L-SEAL-V2')]
    raw = ROOT / 'app/src/main/assets'
    expected = {f.relative_to(raw).as_posix() for f in (raw/'web').rglob('*')
                if f.is_file() and (f.suffix in ('.css', '.js') or f == raw/'web/index.html')}
    require(set(proof) == expected, 'Source/proof inventory mismatch')
    syntax, nonces = {}, set()
    with ZipFile(args.apk) as archive:
        names = [n[7:] for n in archive.namelist() if n.startswith('assets/web/') and not n.endswith('/')]
        require(len(names) == len(set(names)), 'Duplicate packaged path')
        names.remove('web/asset-seal.manifest')
        seal = archive.read('assets/web/asset-seal.manifest').decode().splitlines()
        tag, count, master = seal[0].split(' ')
        require(tag == '#77SEAL1' and int(count) == len(names) == len(seal)-1, 'Invalid seal inventory')
        table = hmac.new(seal_key, f'77L-MASTER-V1\0{count}\0'.encode(), sha256)
        seen = set()
        for line in seal[1:]:
            mac, path = line.split(' ', 1)
            table.update(f'{mac}:{path}\n'.encode())
            buf = archive.read('assets/'+path)
            want = hmac.new(seal_key, b'77L-WEB-V1\0'+path.encode()+b'\0'+buf, sha256).hexdigest()
            require(hmac.compare_digest(want, mac), 'Ciphertext/asset seal mismatch: '+path)
            seen.add(path)
            if path not in expected:
                require(not path.endswith(('.js', '.css')) and Path(path).suffix.lower() not in ('.md', '.map'),
                        'Unexpected packaged source: '+path)
                continue
            nonce = buf[4:16]
            require(buf[:4] == b'77W2' and nonce not in nonces, 'Invalid envelope/nonce: '+path)
            nonces.add(nonce)
            if path in ('web/app.js', 'web/vip.js', 'web/index.html'):
                require(not any(x in buf for x in (b'function', b'window', b'<!DOCTYPE')), 'Plaintext marker: '+path)
            decoded = ChaCha20.new(key=key, nonce=nonce).decrypt(buf[16:])
            digest = sha256(decoded).digest()
            require(digest.hex() == proof[path], 'Pre-encryption digest mismatch: '+path)
            require(nonce == hmac.digest(nonce_key, path.encode()+b'\0'+digest, 'sha256')[:12], 'Nonce mismatch: '+path)
            syntax[path] = decoded.decode('utf8')
        require(table.hexdigest() == master and seen == set(names) and set(syntax) == expected, 'Incomplete verification')
        for name in ('web/vendor/LICENSE.txt', 'web/vendor/javascript-obfuscator-LICENSE.txt'):
            require(len(archive.read('assets/'+name).decode('utf8')) > 100, 'Unreadable notice: '+name)
        align = validate_elf(archive.read('lib/arm64-v8a/libledger_guard.so'), (master_key, key, seal_key))
    entry = Entry()
    entry.feed(syntax['web/index.html'])
    require({'html', 'body', 'head', 'script'} <= entry.tags and entry.links, 'Invalid HTML entry')
    for link in entry.links:
        require(posixpath.normpath(posixpath.join('web', link)) in seen, 'Missing HTML dependency: '+link)
    js = """const fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const css=require(require.resolve('postcss',{paths:[path.resolve('admin'),path.resolve('admin/node_modules/vite')]}));
for (const [name,body] of Object.entries(JSON.parse(fs.readFileSync(0,'utf8')))) {
  if(name.endsWith('.js')) new vm.Script(body,{filename:name});
  if(name.endsWith('.css')) css.parse(body,{from:name});
}"""
    subprocess.run(['node','-e',js], input=json.dumps(syntax).encode(), cwd=ROOT, check=True)
    print(f'PASS: {len(syntax)}/{len(expected)} encrypted files match original build digests; '
          f'{len(seen)} seals; JS/CSS/HTML parse; stripped ARM64 PT_LOAD {align}')


if __name__ == '__main__':
    main()
