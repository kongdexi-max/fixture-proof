"""Independent checks for the fixed FourPoint example, not a general PCB parser."""

import json
from itertools import combinations
from pathlib import Path


def check(condition, message):
    if not condition:
        raise ValueError(message)


def verify(folder):
    index = json.loads((folder / "FourPoint.eprj3").read_text(encoding="utf-8"))
    lines = (folder / "pcb/FourPoint.epcb2").read_text(encoding="utf-8").splitlines()
    check(len(lines) == 56, "Unexpected record count")
    docs = {}
    for number, line in enumerate(lines, 1):
        check(line.endswith("|"), f"Unterminated record at {number}")
        head, data = map(json.loads, line[:-1].split("||", 1))
        kind = head["type"]
        if kind == "DOCHEAD":
            check(data["docType"] not in docs, "Duplicate document")
            doc = docs[data["docType"]] = {"head": data}
        else:
            objects = doc.setdefault(kind, {})
            check(head["id"] not in objects, f"Duplicate {kind} at {number}")
            objects[head["id"]] = data

    fp, pcb = docs["FOOTPRINT"], docs["PCB"]
    meta = pcb["META"]["META"]
    header = pcb["head"]
    profile = index["profile"]
    entry = profile["pcbs"][header["uuid"]]
    check(header["uuid"] == entry["uuid"], "PCB UUID mismatch")
    check(header["version"] == entry["version"], "PCB version mismatch")
    check(meta["title"] == entry["title"] == "FourPoint", "PCB title mismatch")
    check(meta["board"] == entry["board"] == profile["boards"][entry["board"]]["uuid"],
          "Board reference mismatch")

    ((pad_id, pad),) = fp["PAD"].items()
    check((pad["centerX"], pad["centerY"], pad["layerId"], pad["num"]) == (0, 0, 12, "1"),
          "Expected one centered multilayer pad")
    check(pad["plated"] and pad["hole"] == {"holeType": "ROUND", "width": 40, "height": 40},
          "Expected plated round drill")
    check(pad["defaultPad"] == {"padType": "ELLIPSE", "width": 100, "height": 100},
          "Expected round copper land")
    check(len(pcb["COMPONENT"]) == len(pcb["PAD_NET"]) == 4, "Expected four points")
    check(len(pcb["ATTR"]) == 8, "Expected two attributes per point")
    points = {}
    for key, data in pcb["PAD_NET"].items():
        tag, component_id, num, pid = json.loads(key)
        check((tag, num, pid) == ("PAD_NET", "1", pad_id), "Invalid pad reference")
        part = pcb["COMPONENT"][component_id]
        attrs = {a["key"]: a["value"] for a in pcb["ATTR"].values()
                 if a["parentId"] == component_id}
        check(attrs["Footprint"] == fp["head"]["uuid"], "Footprint reference mismatch")
        check(part["layerId"] == 1 and part["angle"] == 0, "Expected top placement")
        points[attrs["Designator"]] = (part["x"], part["y"], data["padNet"])
    check(points == {"TP1": (300, -275, "LOOP_A"), "TP2": (900, -275, "LOOP_B"),
                     "TP3": (300, -625, "LOOP_A"), "TP4": (900, -625, "LOOP_B")},
          "Unexpected test point assignment")

    check(len(pcb["LINE"]) == 2, "Expected two traces")
    traces = {}
    for line in pcb["LINE"].values():
        check(line["layerId"] == 1 and line["width"] == 24, "Unexpected trace")
        traces[line["netName"]] = {(line["startX"], line["startY"]),
                                   (line["endX"], line["endY"])}
    check(set(traces) == {"LOOP_A", "LOOP_B"}, "Unexpected trace names")
    for a, b in combinations(sorted(points), 2):
        ax, ay, anet = points[a]
        bx, by, bnet = points[b]
        direct = {(ax, ay), (bx, by)} == traces[anet]
        check(direct == (anet == bnet), f"Trace and net mismatch for {a}, {b}")
        print(f"{a}.1  {b}.1  " + (f"direct trace on {anet}" if direct else "different nets"))


if __name__ == "__main__":
    verify(Path(__file__).resolve().parent)
