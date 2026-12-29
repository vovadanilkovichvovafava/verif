#!/usr/bin/env python3
"""First install of the private Murr demo. Run from the uploaded staging directory."""
import fcntl
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import stat
import subprocess
import sys
import tempfile
import time

DOMAIN = "murr.82-118-16-165.sslip.io"
ORIGIN = "https://" + DOMAIN
PORT = 18786
NAME = "murr-demo"
IMAGE = "docker.io/library/node:24-bookworm-slim"
LABEL = "io.sslip.murr.release"
SOURCE = Path.cwd() / "app"
BASE = Path("/opt/murr")
APP = BASE / "app"
STAMP = BASE / ".murr-release"
DATA = Path("/var/lib/murr")
OWNER = DATA / "owner.json"
CADDY = Path("/etc/caddy/Caddyfile")
BACKUPS = Path("/var/backups/murr")
BLOCK = f"""# BEGIN private Murr demo
{DOMAIN} {{
    encode zstd gzip
    header Cache-Control "private, no-store"
    reverse_proxy 127.0.0.1:{PORT}
}}
# END private Murr demo
""".encode()


class Stop(Exception):
    pass


def require(ok, message):
    if not ok:
        raise Stop(message)


def run(*cmd, feed=None, timeout=60):
    # Never inherit the SSH input stream. Capture diagnostics privately too.
    opts = {"stdin": subprocess.DEVNULL} if feed is None else {"input": feed}
    try:
        p = subprocess.run(cmd, cwd=CADDY.parent if cmd[0] == "caddy" else "/",
                           capture_output=True, timeout=timeout, **opts)
    except (OSError, subprocess.TimeoutExpired):
        raise Stop(f"Не удалось выполнить {cmd[0]} {cmd[1]}.") from None
    require(p.returncode == 0, f"Ошибка {cmd[0]} {cmd[1]} (код {p.returncode}).")
    return p.stdout.decode("utf-8", "replace").strip()


def check_path(path):
    require(path.resolve() == path, f"Символьная ссылка в пути {path}.")


def manifest(root):
    check_path(root)
    require(root.is_dir(), f"Отсутствует каталог {root}.")
    entries = {}
    for p in root.rglob("*"):
        rel = p.relative_to(root).as_posix()
        require(not p.is_symlink(), "Ссылки в app не разрешены.")
        if rel in ("migrations","visual") and p.is_dir():
            continue
        require(p.is_file() and (rel in ("server.mjs", "worker.mjs", "shop.mjs", "assistant.mjs", "telegram.mjs", "legal.mjs", "catalog.mjs", "login.html", "guides.mjs", "seo-dashboard.mjs", "seo-positions.mjs", "seo-google.mjs", "seo-yandex.mjs", "seo-live.mjs", "seo-sync.mjs", "seo-auth.mjs", "seo-nav.mjs", "seo-index.mjs", "seo-tools.mjs", "seo-audit.mjs", "seo-publish.mjs", "seo-ranks.mjs", "seo-digest.mjs", "postgres.mjs", "guides-en.mjs", "guides-practice.mjs", "guides-workflows.mjs", "guides-ad-demo.mjs", "seo-topics.mjs", "visits.mjs", "reach.mjs", "push.mjs", "replay.mjs", "receipts.mjs", "recorder.js", "player.js", "player.css", "icon-192.png", "icon-512.png", "store-pages.mjs", "store-shell.mjs", "claude-pages.mjs", "comparison.mjs", "payment-request.mjs", "rates.mjs", "quote-calculator.mjs", "offers.mjs", "public-metrics.mjs", "favicon.ico", "visual/claude-code-first-project.png", "visual/claude-compare-pdf.png", "visual/claude-csv-duplicates.png", "visual/claude-excel-ads.png", "visual/claude-identity.png", "visual/claude-login-support.png", "visual/claude-md.png", "visual/claude-meeting-notes.png", "visual/claude-plans.png", "visual/claude-projects.png", "visual/claude-team-seats.png", "visual/claude-usage-limits.png", "visual/guides.png", "visual/material-code.png", "visual/material-support.png", "visual/material-tables.png", "visual/store.png", "visual/murr-catalog-1.webp", "visual/claude-pro.webp", "visual/claude-max.webp", "visual/claude-ultra.webp") or
                re.fullmatch(r"migrations/[0-9]+_[a-zA-Z0-9_-]+\.sql", rel)),
                "В каталоге app обнаружены посторонние файлы.")
        entries[rel] = hashlib.sha256(p.read_bytes()).hexdigest()
    require({"server.mjs", "worker.mjs", "shop.mjs", "assistant.mjs", "telegram.mjs", "legal.mjs", "catalog.mjs", "login.html", "guides.mjs", "seo-dashboard.mjs", "seo-positions.mjs", "seo-google.mjs", "seo-yandex.mjs", "seo-live.mjs", "seo-sync.mjs", "seo-auth.mjs", "seo-nav.mjs", "seo-index.mjs", "seo-tools.mjs", "seo-audit.mjs", "seo-publish.mjs", "seo-ranks.mjs", "seo-digest.mjs", "postgres.mjs", "guides-en.mjs", "guides-practice.mjs", "guides-workflows.mjs", "guides-ad-demo.mjs", "seo-topics.mjs", "visits.mjs", "reach.mjs", "push.mjs", "replay.mjs", "receipts.mjs", "recorder.js", "player.js", "player.css", "icon-192.png", "icon-512.png", "store-pages.mjs", "store-shell.mjs", "claude-pages.mjs", "comparison.mjs", "payment-request.mjs", "rates.mjs", "quote-calculator.mjs", "offers.mjs", "public-metrics.mjs", "favicon.ico", "visual/claude-code-first-project.png", "visual/claude-compare-pdf.png", "visual/claude-csv-duplicates.png", "visual/claude-excel-ads.png", "visual/claude-identity.png", "visual/claude-login-support.png", "visual/claude-md.png", "visual/claude-meeting-notes.png", "visual/claude-plans.png", "visual/claude-projects.png", "visual/claude-team-seats.png", "visual/claude-usage-limits.png", "visual/guides.png", "visual/material-code.png", "visual/material-support.png", "visual/material-tables.png", "visual/store.png", "visual/murr-catalog-1.webp", "visual/claude-pro.webp", "visual/claude-max.webp", "visual/claude-ultra.webp", "migrations/0000_cabinet.sql",
             "migrations/0001_management.sql", "migrations/0002_shop.sql", "migrations/0003_feedback.sql", "migrations/0004_balance.sql", "migrations/0005_catalog.sql", "migrations/0006_delivery.sql", "migrations/0007_visits.sql", "migrations/0008_wording.sql", "migrations/0009_sources.sql", "migrations/0010_heard.sql", "migrations/0011_seo.sql", "migrations/0012_search.sql", "migrations/0013_seo_tools.sql", "migrations/0014_replays.sql", "migrations/0015_receipts.sql"}.issubset(entries),
            "Неполная сборка Murr.")
    return hashlib.sha256(json.dumps(entries, sort_keys=True).encode()).hexdigest()


def install_app(release):
    # Never replace an application. Only an identical release may be retried.
    with tempfile.TemporaryDirectory(dir=BASE.parent, prefix=".murr-") as tmp:
        package = Path(tmp) / "package"
        package.mkdir(mode=0o700)
        target = package / "app"
        shutil.copytree(SOURCE, target, symlinks=True)
        require(manifest(target) == release, "Сборка изменилась во время установки.")
        for path in [target, *target.rglob("*")]:
            path.chmod(0o755 if path.is_dir() else 0o644)
        (package / STAMP.name).write_text(release + "\n")
        require(not os.path.lexists(BASE), "Путь приложения уже используется.")
        os.rename(package, BASE)


def probe():
    for _ in range(35):
        conn = http.client.HTTPConnection("127.0.0.1", PORT, timeout=2)
        try:
            conn.request("GET", "/healthz", headers={"Host": DOMAIN, "X-Forwarded-Proto": "https"})
            res = conn.getresponse()
            if (res.status == 200 and res.getheader("Content-Type", "").split(";")[0] == "text/plain"
                    and res.read(64).strip() == b"murr-ok"):
                return
        except (OSError, http.client.HTTPException):
            pass
        finally:
            conn.close()
        time.sleep(0.5)
    raise Stop("Приложение не прошло проверку /healthz.")


def replace_config(expected, content, metadata):
    fd, filename = tempfile.mkstemp(prefix=".murr-", dir=CADDY.parent)
    try:
        with os.fdopen(fd, "wb") as file:
            file.write(content)
            os.fchown(file.fileno(), metadata.st_uid, metadata.st_gid)
            os.fchmod(file.fileno(), stat.S_IMODE(metadata.st_mode))
            file.flush()
            os.fsync(file.fileno())
        check_path(CADDY)
        require(CADDY.read_bytes() == expected, "Caddyfile изменён другим процессом.")
        os.replace(filename, CADDY)
    finally:
        Path(filename).unlink(missing_ok=True)


def validate(config):
    run("caddy", "validate", "--config", str(config), "--adapter", "caddyfile")


def reload_caddy():
    run("systemctl", "reload", "caddy")
    run("systemctl", "is-active", "--quiet", "caddy")


def main():
    os.umask(0o077)
    require(os.geteuid() == 0, "Установка требует root.")
    require(not sys.stdin.isatty(), "Передайте строку через защищённый stdin без терминала.")
    for binary in ("docker", "caddy", "systemctl"):
        require(shutil.which(binary), f"Не найден {binary}.")
    for path in (BASE, APP, STAMP, DATA, OWNER, CADDY, BACKUPS):
        check_path(path)
    require(CADDY.is_file() and CADDY.stat().st_nlink == 1, "Нужен обычный файл Caddyfile.")
    run("systemctl", "is-active", "--quiet", "caddy")
    run("docker", "info", "--format", "{{.ServerVersion}}")
    release = manifest(SOURCE)
    previous = BASE.exists()
    if previous:
        require(BASE.is_dir() and BASE.stat().st_uid == 0 and STAMP.is_file()
                and STAMP.read_text().strip() == release and manifest(APP) == release,
                "Путь /opt/murr занят или версия отличается. Обновление не выполнялось.")
    if DATA.exists():
        require(previous and DATA.is_dir() and DATA.stat().st_uid == 1000
                and stat.S_IMODE(DATA.stat().st_mode) == 0o700, "Каталог данных занят.")
        if OWNER.exists():
            require(OWNER.is_file() and OWNER.stat().st_uid == 1000 and OWNER.stat().st_nlink == 1,
                    "Проверьте файл владельца Murr.")
        else:
            require(not any(DATA.iterdir()), "В каталоге есть данные без владельца. Сброс запрещён.")
    configured = OWNER.exists()
    before = CADDY.read_bytes()
    metadata = CADDY.stat()
    installed = BLOCK in before
    validate(CADDY)
    live_config = run("caddy", "adapt", "--config", str(CADDY), "--adapter", "caddyfile")
    if installed:
        require(previous and configured and before.count(DOMAIN.encode()) == 1,
                "Адрес Murr уже используется другой конфигурацией.")
    else:
        require(DOMAIN not in live_config.lower() and DOMAIN.encode() not in before.lower()
                and f"127.0.0.1:{PORT}" not in live_config,
                "Домен или порт уже упоминается в Caddy.")
    current = run("docker", "container", "ls", "-a", "--no-trunc", "--filter",
                  f"name=^/{NAME}$", "--format", "{{.ID}}")
    running = False
    if current:
        require(previous and configured and re.fullmatch("[0-9a-f]{64}", current), "Имя Docker занято.")
        label = run("docker", "inspect", "--format", '{{index .Config.Labels "' + LABEL + '"}}', current)
        require(label == release, "Под этим именем запущен другой контейнер.")
        running = run("docker", "inspect", "--format", "{{.State.Running}}", current) == "true"
    if not running:
        with socket.socket() as sock:
            try:
                sock.bind(("127.0.0.1", PORT))
            except OSError:
                raise Stop(f"Порт {PORT} занят.") from None
    if not configured:
        secret = sys.stdin.buffer.readline(4097)
        require(1 < len(secret) <= 4096 and secret.endswith(b"\n")
                and not any(x in secret for x in (b"\x00", b"\r")),
                "Ожидается одна строка через stdin.")
    if not current:
        run("docker", "pull", IMAGE, timeout=360)
        digest = run("docker", "image", "inspect", "--format", "{{.Id}}", IMAGE)
        require(re.fullmatch(r"sha256:[a-f0-9]{64}", digest), "Не удалось определить образ Node.")
    if not previous:
        install_app(release)
    if not DATA.exists():
        DATA.mkdir(mode=0o700)
        os.chown(DATA, 1000, 1000)
    opts = ["--user", "1000:1000", "--read-only", "--cap-drop=ALL",
            "--security-opt=no-new-privileges", "--pids-limit", "128", "--memory", "384m",
            "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=16m", "--workdir", "/app",
            "--mount", f"type=bind,src={APP},dst=/app,readonly",
            "--mount", f"type=bind,src={DATA},dst=/data",
            "-e", "PORT=3000", "-e", f"PUBLIC_ORIGIN={ORIGIN}", "-e", "DATA_DIR=/data"]
    if not configured:
        try:
            run("docker", "run", "--rm", "--network", "none", "--log-driver=none", "-i",
                *opts, digest, "node", "/app/server.mjs", "init", feed=secret)
        finally:
            del secret
        require(OWNER.is_file() and not OWNER.is_symlink() and OWNER.stat().st_uid == 1000,
                "Инициализация владельца не завершена.")
        print("Владелец создан. При повторном запуске пароль останется прежним.", flush=True)
    else:
        print("Сохранён существующий владелец. Пароль не изменён.", flush=True)
    created = started = changed = reloading = False
    candidate = before + b"\n\n" + BLOCK
    try:
        if not current:
            current = run("docker", "create", "--name", NAME, "--label", f"{LABEL}={release}",
                          "--restart", "unless-stopped", "--log-opt", "max-size=5m",
                          "--log-opt", "max-file=2", "-p", f"127.0.0.1:{PORT}:3000",
                          *opts, digest, "node", "/app/server.mjs")
            require(re.fullmatch("[0-9a-f]{64}", current), "Docker не вернул идентификатор.")
            created = True
        if not running:
            run("docker", "start", current)
            started = True
        probe()
        if not installed:
            BACKUPS.mkdir(mode=0o700, parents=True, exist_ok=True)
            require(BACKUPS.is_dir() and BACKUPS.stat().st_uid == 0
                    and stat.S_IMODE(BACKUPS.stat().st_mode) == 0o700,
                    "Каталог резервных копий должен быть закрыт для посторонних.")
            fd, backup = tempfile.mkstemp(prefix="Caddyfile-", suffix=".bak", dir=BACKUPS)
            with os.fdopen(fd, "wb") as file:
                file.write(before)
                file.flush()
                os.fsync(file.fileno())
            print("Резервная копия Caddyfile:", backup, flush=True)
            replace_config(before, candidate, metadata)
            changed = True
            validate(CADDY)
            require(CADDY.read_bytes() == candidate, "Конфигурация изменилась до применения.")
            reloading = True
            reload_caddy()
            probe()
        print("Murr запущен. HTTPS проверяется отдельно.", ORIGIN + "/admin", flush=True)
    except BaseException:
        # Preserve the owner and database even when TLS routing cannot be installed.
        # Only undo the container created/started by this run, using the full ID.
        if changed:
            try:
                replace_config(candidate, before, metadata)
                if reloading:
                    validate(CADDY)
                    reload_caddy()
            except BaseException:
                raise Stop("Не удалось безопасно откатить Caddy. Проверьте конфигурацию и резервную копию "
                           + backup + ". Контейнер оставлен без изменений.") from None
        if created:
            run("docker", "rm", "-f", current)
        elif started:
            run("docker", "stop", current)
        raise


def interrupt(*_):
    raise Stop("Установка прервана.")


if __name__ == "__main__":
    try:
        signal.signal(signal.SIGTERM, interrupt)
        signal.signal(signal.SIGHUP, interrupt)
        with open("/run/lock/murr-demo.lock", "a", opener=lambda p, f: os.open(p, f | os.O_NOFOLLOW, 0o600)) as lock:
            fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            main()
    except Stop as exc:
        sys.exit(str(exc))
    except BlockingIOError:
        sys.exit("Уже выполняется установка Murr.")
    except (Exception, KeyboardInterrupt):
        sys.exit("Установка не завершена. Проверьте права, свободное место и доступность Docker и Caddy.")
