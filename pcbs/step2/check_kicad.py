"""Run with Python 3 and KiCad 9. Inputs: Step 2 JSON and corresponding KiCad schematic."""
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from xml.etree import ElementTree

def project_hash(schematic):
    digest = hashlib.sha256()
    for path in sorted(schematic.parent.rglob("*")):
        if path.suffix in {".kicad_sch", ".kicad_sym", ".kicad_pro"} or path.name == "sym-lib-table":
            digest.update(path.relative_to(schematic.parent).as_posix().encode("utf8") + b"\0")
            digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def check(design, schematic):
    cli = shutil.which("kicad-cli") or r"C:\Program Files\KiCad\9.0\bin\kicad-cli.exe"
    root=schematic.resolve().parent
    pending=[schematic.resolve()]
    seen=set()
    while pending:
        sheet=pending.pop()
        if sheet in seen: continue
        seen.add(sheet)
        for child in re.findall(r'\(property\s+"Sheetfile"\s+"([^"]+)"',sheet.read_text(encoding="utf8"),re.I):
            path=(sheet.parent/child).resolve()
            if not path.is_relative_to(root) or not path.is_file():
                raise ValueError("Missing or external schematic sheet: "+child)
            pending.append(path)
    before = project_hash(schematic)
    with tempfile.TemporaryDirectory() as folder:
        report = Path(folder) / "erc.json"
        xml = Path(folder) / "nets.xml"
        subprocess.run([cli, "sch", "erc", "--format", "json", "-o", report, schematic], check=True)
        subprocess.run([cli, "sch", "export", "netlist", "--format", "kicadxml", "-o", xml, schematic], check=True)
        erc = json.loads(report.read_text(encoding="utf8"))
        tree = ElementTree.parse(xml)
    if before != project_hash(schematic):
        raise RuntimeError("CAD files changed during verification. Please rerun.")
    actual, unconnected, renamed = [], [], []
    names = {tuple(sorted(pins)):name for name,pins in design["nets"].items()}
    for net in tree.findall("./nets/net"):
        group = sorted(node.get("ref")+"."+node.get("pin") for node in net.findall("node"))
        if len(group) == 1 and net.get("name", "").startswith("unconnected-("):
            unconnected.append(group[0])
        else:
            actual.append(group)
            expected_name=names.get(tuple(group))
            actual_name=net.get("name","").lstrip("/")
            if expected_name and expected_name != actual_name:
                renamed.append([expected_name, actual_name])
    expected = [sorted(pins) for pins in design["nets"].values()]
    missing = []
    for pins in expected:
        if pins in actual:
            actual.remove(pins)
        else:
            missing.append(pins)
    return dict(format="pcbs2-kicad-1", revision=design["revision"], schematic=schematic.name,
                sha256=before, scope="project-directory", missing=missing,
                renamed=renamed, extra=actual, unconnected=unconnected, erc=erc)

if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit('Usage: python check_kicad.py pcbs2-design.json board.kicad_sch')
    source, schematic = map(Path, sys.argv[1:])
    data = check(json.loads(source.read_text(encoding="utf8")), schematic)
    output = source.with_suffix(".erc.json")
    output.write_text(json.dumps(data, indent=2), encoding="utf8")
    print(output)
