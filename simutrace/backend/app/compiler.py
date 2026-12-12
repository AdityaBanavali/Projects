import hashlib
import re
import shutil
import subprocess
import tempfile
from collections import OrderedDict
from pathlib import Path

from .schemas import CompileResponse

ALLOWED_FQBN = "arduino:avr:uno"
COMPILE_TIMEOUT_SECONDS = 10
MAX_CACHE_ENTRIES = 128

SKETCH_LINE_RE = re.compile(r"sketch\.ino:(\d+)")
FILE_MARKER_RE = re.compile(r"^[/\\].*:\d+")
DISASM_INST_RE = re.compile(r"^\s*([0-9a-fA-F]+):\s+[0-9a-fA-F]{2}\s")

_cache: OrderedDict[str, tuple[str, str, dict[int, list[int]]]] = OrderedDict()


def _cache_key(code: str, fqbn: str) -> str:
    return hashlib.sha256(f"{fqbn}\0{code}".encode("utf-8")).hexdigest()


def _find_hex_file(build_dir: Path) -> Path | None:
    preferred = build_dir / "sketch.ino.hex"
    if preferred.is_file():
        return preferred
    for candidate in sorted(build_dir.glob("*.hex")):
        if not candidate.name.endswith(".with_bootloader.hex"):
            return candidate
    return None


def _find_elf_file(build_dir: Path) -> Path | None:
    preferred = build_dir / "sketch.ino.elf"
    if preferred.is_file():
        return preferred
    return next(iter(sorted(build_dir.glob("*.elf"))), None)


def _find_avr_objdump() -> str | None:
    on_path = shutil.which("avr-objdump")
    if on_path:
        return on_path
    arduino_dir = Path.home() / ".arduino15"
    if arduino_dir.is_dir():
        for candidate in sorted(arduino_dir.glob("**/avr-objdump")):
            if candidate.is_file():
                return str(candidate)
    return None


def _parse_objdump_line_map(elf_path: Path) -> dict[int, list[int]]:
    objdump = _find_avr_objdump()
    if objdump is None:
        return {}
    try:
        proc = subprocess.run([objdump, "-d", "-l", str(elf_path)], capture_output=True, text=True, timeout=5, check=False)
    except Exception:
        return {}
    if proc.returncode != 0:
        return {}

    line_map: dict[int, list[int]] = {}
    current_line: int | None = None
    for raw in proc.stdout.splitlines():
        sketch_match = SKETCH_LINE_RE.search(raw)
        if sketch_match:
            current_line = int(sketch_match.group(1))
            continue
        if FILE_MARKER_RE.match(raw):
            current_line = None
            continue
        if current_line is not None:
            inst = DISASM_INST_RE.match(raw)
            if inst:
                word_pc = int(inst.group(1), 16) >> 1
                pcs = line_map.setdefault(current_line, [])
                if word_pc not in pcs:
                    pcs.append(word_pc)
    return line_map


def compile_sketch(code: str, fqbn: str = ALLOWED_FQBN) -> CompileResponse:
    if fqbn != ALLOWED_FQBN:
        return CompileResponse(success=False, stderr=f"Unsupported board FQBN: {fqbn}")

    key = _cache_key(code, fqbn)
    cached_entry = _cache.get(key)
    if cached_entry is not None:
        _cache.move_to_end(key)
        hex_data, stdout, line_map = cached_entry
        return CompileResponse(success=True, hex=hex_data, stdout=stdout, cached=True, line_map=line_map)

    workdir = tempfile.mkdtemp(dir="/tmp", prefix="simutrace_")
    try:
        sketch_dir = Path(workdir) / "sketch"
        build_dir = Path(workdir) / "build"
        sketch_dir.mkdir(parents=True, exist_ok=True)
        build_dir.mkdir(parents=True, exist_ok=True)
        (sketch_dir / "sketch.ino").write_text(code, encoding="utf-8")

        result = subprocess.run(
            [
                "arduino-cli", "compile", "--fqbn", ALLOWED_FQBN,
                "--build-property", "compiler.cpp.extra_flags=-g",
                "--build-property", "compiler.c.extra_flags=-g",
                "--output-dir", str(build_dir), str(sketch_dir),
            ],
            capture_output=True, text=True, timeout=COMPILE_TIMEOUT_SECONDS, check=False,
        )
        if result.returncode != 0:
            return CompileResponse(success=False, stdout=result.stdout, stderr=result.stderr or "Compilation failed.")

        hex_file = _find_hex_file(build_dir)
        if hex_file is None:
            return CompileResponse(success=False, stdout=result.stdout, stderr="Compilation succeeded but no .hex artifact was produced.")

        hex_data = hex_file.read_text(encoding="utf-8")
        elf_file = _find_elf_file(build_dir)
        line_map = _parse_objdump_line_map(elf_file) if elf_file is not None else {}

        _cache[key] = (hex_data, result.stdout, line_map)
        if len(_cache) > MAX_CACHE_ENTRIES:
            _cache.popitem(last=False)

        return CompileResponse(success=True, hex=hex_data, stdout=result.stdout, stderr=result.stderr, cached=False, line_map=line_map)
    except subprocess.TimeoutExpired:
        return CompileResponse(success=False, stderr=f"Compilation timed out after {COMPILE_TIMEOUT_SECONDS}s.")
    except FileNotFoundError:
        return CompileResponse(success=False, stderr="arduino-cli binary not found in runtime environment.")
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
