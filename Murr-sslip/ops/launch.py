"""Mac installer. Run explicitly from Terminal, using the existing trusted VPS host."""
import getpass
import io
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import time

ROOT=Path(__file__).resolve().parent.parent
IP="82.118.16.165"
URL="https://murr.82-118-16-165.sslip.io"
SSH=["/usr/bin/ssh","-T","-o","StrictHostKeyChecking=yes","-o","ConnectTimeout=12",
     "-o","ClearAllForwardings=yes","-o","ForwardAgent=no","-o","ForwardX11=no",
     "-o","ServerAliveInterval=20","vps"]
def remote(command,body=b"",quiet=False):
    return subprocess.run([*SSH,command],input=body,stdout=subprocess.PIPE if quiet else None,check=True).stdout

def bundle():
    files=["ops/install.py","app/server.mjs","app/worker.mjs","app/shop.mjs","app/assistant.mjs","app/telegram.mjs","app/legal.mjs","app/catalog.mjs","app/login.html", "app/guides.mjs", "app/seo-dashboard.mjs", "app/seo-positions.mjs", "app/seo-google.mjs", "app/seo-yandex.mjs", "app/seo-live.mjs", "app/seo-sync.mjs", "app/seo-auth.mjs", "app/seo-nav.mjs", "app/seo-index.mjs", "app/seo-tools.mjs","app/seo-audit.mjs","app/seo-publish.mjs", "app/seo-ranks.mjs", "app/seo-digest.mjs", "app/postgres.mjs", "app/guides-en.mjs", "app/guides-practice.mjs", "app/guides-workflows.mjs", "app/guides-ad-demo.mjs", "app/seo-topics.mjs", "app/visits.mjs", "app/reach.mjs", "app/push.mjs", "app/replay.mjs", "app/receipts.mjs","app/recorder.js", "app/player.js", "app/player.css", "app/icon-192.png", "app/icon-512.png", "app/store-pages.mjs", "app/store-shell.mjs", "app/claude-pages.mjs", "app/comparison.mjs", "app/payment-request.mjs", "app/rates.mjs", "app/quote-calculator.mjs", "app/offers.mjs", "app/public-metrics.mjs", "app/favicon.ico", "app/visual/claude-code-first-project.png", "app/visual/claude-compare-pdf.png", "app/visual/claude-csv-duplicates.png", "app/visual/claude-excel-ads.png", "app/visual/claude-identity.png", "app/visual/claude-login-support.png", "app/visual/claude-md.png", "app/visual/claude-meeting-notes.png", "app/visual/claude-plans.png", "app/visual/claude-projects.png", "app/visual/claude-team-seats.png", "app/visual/claude-usage-limits.png", "app/visual/guides.png", "app/visual/material-code.png", "app/visual/material-support.png", "app/visual/material-tables.png", "app/visual/store.png", "app/visual/murr-catalog-1.webp", "app/visual/claude-pro.webp", "app/visual/claude-max.webp", "app/visual/claude-ultra.webp",
           "app/migrations/0000_cabinet.sql","app/migrations/0001_management.sql","app/migrations/0002_shop.sql","app/migrations/0003_feedback.sql","app/migrations/0004_balance.sql","app/migrations/0005_catalog.sql", "app/migrations/0006_delivery.sql", "app/migrations/0007_visits.sql", "app/migrations/0008_wording.sql", "app/migrations/0009_sources.sql", "app/migrations/0010_heard.sql", "app/migrations/0011_seo.sql", "app/migrations/0012_search.sql", "app/migrations/0013_seo_tools.sql", "app/migrations/0014_replays.sql","app/migrations/0015_receipts.sql"]
    buff=io.BytesIO()
    with tarfile.open(fileobj=buff,mode="w:gz") as archive:
        for name in files:
            src=ROOT/name
            if src.resolve()!=src or not src.is_file():sys.exit("Проверьте файл "+name)
            archive.add(src,arcname=name,recursive=False)
    return buff.getvalue()

def password():
    if not sys.stdin.isatty():sys.exit("Откройте установщик в Терминале.")
    while True:
        one=getpass.getpass("Придумайте отдельный пароль Murr (от 14 символов) — ")
        if len(one)<14 or len(one.encode())>256 or not one.strip() or any(c in one for c in '\r\n\0'):
            print("Нужно от 14 символов до 256 байт, без переноса строки.")
        elif one!=getpass.getpass("Повторите пароль — "):
            print("Пароли не совпадают.")
        else:return one.encode()+b"\n"

def web(path):
    cmd=["/usr/bin/curl","-q","--silent","--fail","--proto","=https","--max-time","6",URL+path]
    return subprocess.run(cmd,capture_output=True,check=True).stdout

def main():
    print("Murr · Закрытая витрина и админка\n"+URL+"/admin\n",flush=True)
    target=subprocess.check_output(["/usr/bin/ssh","-G","vps"],text=True).splitlines()
    if "hostname "+IP not in target or "user root" not in target:
        sys.exit("Адрес или пользователь SSH vps отличается. Установка остановлена.")
    payload=bundle()
    print("Проверяю доступ к серверу…",flush=True)
    configured=remote("set -eu; test \"$(id -u)\" = 0; command -v docker >/dev/null; command -v python3 >/dev/null; command -v caddy >/dev/null; test -f /etc/caddy/Caddyfile; if test -f /var/lib/murr/owner.json; then echo prior; else echo new; fi",quiet=True).strip()
    if configured not in (b"new",b"prior"):sys.exit("Не удалось определить состояние сервера.")
    secret=password() if configured==b"new" else b""
    stage=remote("umask 077; mktemp -d /tmp/murr.XXXXXXXXXXXX",quiet=True).decode().strip()
    if not re.fullmatch(r"/tmp/murr\.[a-zA-Z0-9]{12}",stage):sys.exit("Неверное имя временного каталога.")
    try:
        print("Устанавливаю Murr. Первое скачивание Node может занять несколько минут…",flush=True)
        remote("set -eu; umask 077; cd "+stage+"; tar --no-same-owner -xzf -",payload)
        remote("cd "+stage+" && python3 -B ops/install.py",secret)
    finally:
        del secret
        try:remote("rm -rf -- "+stage)
        except subprocess.CalledProcessError:print("Не удалось убрать временный каталог сборки",stage)
    print("Проверяю HTTPS и экран входа…",flush=True)
    deadline=time.monotonic()+120
    while time.monotonic()<deadline:
        try:
            if web("/healthz").strip()==b"murr-ok" and b'action="/login?next=admin"' in web("/login?next=admin"):
                print("\nСайт доступен. Войдите с паролем Murr.\n"+URL+"/admin",flush=True)
                if sys.platform=="darwin":subprocess.run(["/usr/bin/open",URL+"/admin"],check=False)
                return
        except subprocess.CalledProcessError:pass
        time.sleep(3)
    sys.exit("Приложение ответило на VPS, но HTTPS с этого Mac пока не проверен. Не вводите пароль до появления защищённого соединения. Повторный запуск проверит адрес ещё раз.")

if __name__=="__main__":
    try:main()
    except (KeyboardInterrupt,EOFError):sys.exit("\nОстановлено.")
    except subprocess.CalledProcessError as e:sys.exit("Ошибка команды "+Path(e.cmd[0]).name+" (код "+str(e.returncode)+"). Проверьте сообщение выше.")
    except OSError as e:sys.exit("Не удалось запустить установку. "+str(e))
