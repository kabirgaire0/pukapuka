#!/usr/bin/env python3
"""Makes the workbooks under fixtures/xlsx/ that tests/unit/xlsx.test.ts reads. Standard library only.

    python3 -I fixtures/xlsx/make.py
        writes small.xlsx, the other workbooks that must be read, and one hostile file for each refusal

    python3 -I fixtures/xlsx/make.py <city table 2026-11, part 1> <2026-11, part 3> <2020-12, part 1>
        also cuts those real workbooks down to the heading rows and the rows of our items

The zip container is written by hand, so that every header field is under control. Each workbook
that must be read is then opened with Python's own zipfile module, a second opinion on the container.
README.md lists every file this script writes and what the reader must do with it.
"""
import hashlib
import os
import re
import struct
import sys
import zipfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
DOS_DATE = ((2026 - 1980) << 9) | (12 << 5) | 30  # every entry is dated 2026-12-30, 00:00
MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG = "http://schemas.openxmlformats.org/package/2006/relationships"
DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

# ---------------------------------------------------------------------------------------------
# The parts of the small workbook
# ---------------------------------------------------------------------------------------------

STRINGS = [
    "<si><t>品目</t></si>",  # 0
    "<si><t>鶏卵</t></si>",  # 1
    '<si><t>牛乳</t><rPh sb="0" eb="2"><t>ギュウニュウ</t></rPh><phoneticPr fontId="1"/></si>',  # 2: a phonetic run
    '<si><r><t>食</t></r><r><rPr><b/></rPr><t>パン</t></r><rPh sb="0" eb="1"><t>ショク</t></rPh></si>',  # 3: two runs
    "<si><t>A&amp;B &lt;1&gt; &quot;q&quot; &apos;a&apos; &#12354;&#x3044;&#x1F95A;</t></si>",  # 4: entities
    '<si><t xml:space="preserve"> 1袋･5kg </t></si>',  # 5: spaces that count
    "<si><t>円</t></si>",  # 6
    "<si><t>...</t></si>",  # 7: the survey's mark for "not surveyed here"
    "<si><t/></si>",  # 8: an empty text
    "<si><t>second sheet</t></si>",  # 9
]

DATA_ROWS = [
    '<row r="1" spans="1:4"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>6</v></c></row>',
    '<row r="2" spans="1:4"><c r="A2" t="s"><v>1</v></c><c r="B2" s="1"><v>324</v></c><c r="C2" s="1"/></row>',
    '<row r="3"><c r="A3" t="s"><v>2</v></c><c r="C3"><v>260</v></c></row>',
    '<row r="4"><c r="A4" t="s"><v>3</v></c><c r="B4"><v>574.5</v></c><c r="C4"><v>-2</v></c><c r="D4" t="s"><v>7</v></c></row>',
    '<row r="5"><c r="A5" s="1"/></row>',
    '<row r="7"><c r="A7" t="s"><v>4</v></c><c r="B7" t="s"><v>5</v></c><c r="C7" t="s"><v>8</v></c>'
    '<c r="D7" t="n"><v>2026001111</v></c><c r="AB7"><v>7</v></c></row>',
]


def sheet_xml(rows):
    return (DECL + '<worksheet xmlns="%s"><dimension ref="A1:AB7"/><sheetData>\n' % MAIN + "\n".join(rows)
            + '\n</sheetData><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>')


def base_parts():
    ct = "application/vnd.openxmlformats-officedocument.spreadsheetml."
    return {
        "[Content_Types].xml": DECL + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="%ssheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="%sworksheet+xml"/>'
        '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="%sworksheet+xml"/>'
        '<Override PartName="/xl/sharedStrings.xml" ContentType="%ssharedStrings+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="%sstyles+xml"/></Types>' % (ct, ct, ct, ct, ct),
        "_rels/.rels": DECL + '<Relationships xmlns="%s"><Relationship Id="rId1" Type="%s/officeDocument" '
        'Target="xl/workbook.xml"/></Relationships>' % (PKG, REL),
        # The workbook lists "data" first. Its part is sheet2.xml, which also comes later in the archive.
        "xl/workbook.xml": DECL + '<workbook xmlns="%s" xmlns:r="%s" '
        'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><fileVersion appName="xl"/>'
        '<mc:AlternateContent><mc:Choice Requires="x15"><x15ac:absPath '
        'xmlns:x15ac="http://schemas.microsoft.com/office/spreadsheetml/2010/11/ac" url="C:\\tests\\"/></mc:Choice>'
        '</mc:AlternateContent><sheets><sheet name="data" sheetId="5" r:id="rId7"/>'
        '<sheet name="notes" sheetId="1" r:id="rId1"/></sheets></workbook>' % (MAIN, REL),
        # One target is written from the workbook's folder, the other from the root: both forms are allowed.
        "xl/_rels/workbook.xml.rels": DECL + '<Relationships xmlns="%s">'
        '<Relationship Id="rId3" Type="%s/sharedStrings" Target="sharedStrings.xml"/>'
        '<Relationship Id="rId1" Type="%s/worksheet" Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId4" Type="%s/styles" Target="styles.xml"/>'
        '<Relationship Id="rId7" Type="%s/worksheet" Target="/xl/worksheets/sheet2.xml"/>'
        '<Relationship Id="rId5" Type="%s/customXml" Target="../customXml/item1.xml"/>'
        '</Relationships>' % (PKG, REL, REL, REL, REL, REL),
        "xl/sharedStrings.xml": DECL + '<sst xmlns="%s" count="12" uniqueCount="%d">' % (MAIN, len(STRINGS))
        + "".join(STRINGS) + "</sst>",
        "xl/styles.xml": DECL + '<styleSheet xmlns="%s"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font>'
        '</fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/>'
        '</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>' % MAIN,
        "xl/worksheets/sheet1.xml": DECL + '<worksheet xmlns="%s"><sheetData><row r="1"><c r="A1" t="s"><v>9</v></c>'
        '<c r="B1"><v>1</v></c></row></sheetData></worksheet>' % MAIN,
        "xl/worksheets/sheet2.xml": sheet_xml(DATA_ROWS),
        "customXml/item1.xml": DECL + "<note/>",
    }


# The order in the archive is not the order in the workbook, and three entries are stored, not deflated.
ORDER = ["[Content_Types].xml", "_rels/.rels", "xl/worksheets/sheet1.xml", "xl/styles.xml", "xl/worksheets/sheet2.xml",
         "xl/sharedStrings.xml", "customXml/item1.xml", "xl/_rels/workbook.xml.rels", "xl/workbook.xml"]
STORED = {"xl/workbook.xml", "xl/worksheets/sheet1.xml", "_rels/.rels"}
# Excel pads local headers with an extra field that the central directory does not mention (the real
# workbooks of the city table carry 40 to 520 such bytes), so the data starts where the LOCAL header says.
PADDED = {"xl/worksheets/sheet2.xml": 40, "xl/sharedStrings.xml": 264, "[Content_Types].xml": 520}

# ---------------------------------------------------------------------------------------------
# A zip writer with every field under control
# ---------------------------------------------------------------------------------------------


def deflate(data):
    c = zlib.compressobj(9, zlib.DEFLATED, -15)
    return c.compress(data) + c.flush()


def pad(n):
    return struct.pack("<HH", 0xA220, n - 4) + b"\0" * (n - 4) if n else b""


def entry(name, data, method=8, **over):
    data = data.encode("utf-8") if isinstance(data, str) else data
    e = {"name": name.encode("utf-8"), "method": method, "flags": 0x6 if method == 8 else 0,
         "crc": zlib.crc32(data) & 0xFFFFFFFF, "size": len(data), "local_extra": b"", "descriptor": False,
         "packed": data if method == 0 else deflate(data)}
    e.update(over)
    return e


def entries(parts, stored=STORED, padded=PADDED, **over):
    return [entry(n, parts[n], 0 if n in stored else 8, local_extra=pad(padded.get(n, 0)), **over) for n in ORDER if n in parts]


def archive(items, comment=b"", zip64=False):
    out, central = bytearray(), bytearray()
    for e in items:
        offset = len(out)
        flags = e["flags"] | (0x8 if e["descriptor"] else 0)
        crc, packed, size = (0, 0, 0) if e["descriptor"] else (e["crc"], len(e["packed"]), e["size"])
        out += struct.pack("<IHHHHHIIIHH", 0x04034B50, 20, flags, e["method"], 0, DOS_DATE, crc, packed, size,
                           len(e["name"]), len(e["local_extra"])) + e["name"] + e["local_extra"] + e["packed"]
        if e["descriptor"]:
            out += struct.pack("<IIII", 0x08074B50, e["crc"], len(e["packed"]), e["size"])
        central += struct.pack("<IHHHHHHIIIHHHHHII", 0x02014B50, 45, 20, flags, e["method"], 0, DOS_DATE, e["crc"],
                               len(e["packed"]), e["size"], len(e["name"]), 0, 0, 0, 0, 0, offset) + e["name"]
    start, n = len(out), len(items)
    out += central
    if zip64:  # a real zip64 archive: its own end record and locator, and markers in the old end record
        at = len(out)
        out += struct.pack("<IQHHIIQQQQ", 0x06064B50, 44, 45, 45, 0, 0, n, n, len(central), start)
        out += struct.pack("<IIQI", 0x07064B50, 0, at, 1)
        out += struct.pack("<IHHHHIIH", 0x06054B50, 0, 0, 0xFFFF, 0xFFFF, 0xFFFFFFFF, 0xFFFFFFFF, len(comment)) + comment
    else:
        out += struct.pack("<IHHHHIIH", 0x06054B50, 0, 0, n, n, len(central), start, len(comment)) + comment
    return bytes(out)


def change(parts, name, old, new):
    assert parts[name].count(old) == 1, (name, old, parts[name].count(old))
    out = dict(parts)
    out[name] = parts[name].replace(old, new)
    return out


def with_entry(items, name, **over):
    assert sum(1 for e in items if e["name"] == name.encode()) == 1, name
    return [dict(e, **over) if e["name"] == name.encode() else e for e in items]


# ---------------------------------------------------------------------------------------------
# The files
# ---------------------------------------------------------------------------------------------

DATA, SST, WB, RELS = "xl/worksheets/sheet2.xml", "xl/sharedStrings.xml", "xl/workbook.xml", "xl/_rels/workbook.xml.rels"
B2, A2, EGGS = '<c r="B2" s="1"><v>324</v></c>', '<c r="A2" t="s"><v>1</v></c>', "<t>鶏卵</t>"


def hand_made():
    p = base_parts()
    good, bad = {}, {}
    # --- workbooks that must be read ---
    good["small.xlsx"] = archive(entries(p))
    good["stored.xlsx"] = archive(entries(p, stored=set(ORDER), padded={}))
    good["descriptor.xlsx"] = archive(entries(p, descriptor=True))
    good["sheet-name.xlsx"] = archive(entries(change(p, WB, 'name="data"', 'name="a&amp;b &#x8868;"')))
    good["hidden-sheet.xlsx"] = archive(entries(change(p, WB, 'name="data"', 'name="data" state="hidden"')))
    very = change(p, WB, 'name="data"', 'name="data" state="veryHidden"')  # a state that Excel's own menus do not show
    good["very-hidden-sheet.xlsx"] = archive(entries(change(very, WB, 'name="notes"', 'name="notes" state="visible"')))
    good["external-rel.xlsx"] = archive(entries(change(
        p, RELS, "</Relationships>",
        '<Relationship Id="rId8" Type="%s/externalLink" Target="file:///etc/passwd" TargetMode="External"/>'
        '<Relationship Id="rId9" Type="%s/worksheet" Target="../../outside.xml"/></Relationships>' % (REL, REL))))
    # --- one cell the reader must refuse, each naming the cell ---
    bad["formula.xlsx"] = archive(entries(change(p, DATA, B2, '<c r="B2" s="1"><f>SUM(1,323)</f><v>324</v></c>')))
    bad["inline-string.xlsx"] = archive(entries(change(p, DATA, A2, '<c r="A2" t="inlineStr"><is><t>鶏卵</t></is></c>')))
    bad["boolean.xlsx"] = archive(entries(change(p, DATA, B2, '<c r="B2" t="b"><v>1</v></c>')))
    bad["error-cell.xlsx"] = archive(entries(change(p, DATA, B2, '<c r="B2" t="e"><v>#N/A</v></c>')))
    bad["cell-type.xlsx"] = archive(entries(change(p, DATA, B2, '<c r="B2" t="d"><v>2026-11-01</v></c>')))
    bad["number-form.xlsx"] = archive(entries(change(p, DATA, B2, '<c r="B2" s="1"><v>3.24E2</v></c>')))
    bad["huge-number.xlsx"] = archive(entries(change(p, DATA, B2, '<c r="B2" s="1"><v>%s</v></c>' % ("9" * 400))))
    bad["two-values.xlsx"] = archive(entries(change(p, DATA, B2, '<c r="B2" s="1"><v>324</v><v>999</v></c>')))
    bad["mixed-value.xlsx"] = archive(entries(change(p, DATA, B2, '<c r="B2" s="1"><v>32<note/>4</v></c>')))
    bad["shared-index.xlsx"] = archive(entries(change(p, DATA, A2, '<c r="A2" t="s"><v>99</v></c>')))
    bad["duplicate-cell.xlsx"] = archive(entries(change(p, DATA, B2, B2 + '<c r="B2"><v>999</v></c>')))
    bad["duplicate-row.xlsx"] = archive(entries(change(p, DATA, '<row r="3">', '<row r="2">' + B2.replace("324", "999") + '</row>\n<row r="3">')))
    bad["stray-text.xlsx"] = archive(entries(change(p, DATA, B2, '<c r="B2" s="1">324</c>')))
    bad["stray-element.xlsx"] = archive(entries(change(p, DATA, B2, "<choice>" + B2 + "</choice>")))
    bad["no-reference.xlsx"] = archive(entries(change(p, DATA, B2, '<c s="1"><v>324</v></c>')))
    bad["wrong-row.xlsx"] = archive(entries(change(p, DATA, B2, '<c r="B3" s="1"><v>324</v></c>')))
    bad["no-row-number.xlsx"] = archive(entries(change(p, DATA, '<row r="3">', "<row>")))
    bad["no-sheet-data.xlsx"] = archive(entries(dict(p, **{DATA: DECL + '<chartsheet xmlns="%s"><sheetViews>'
                                                           '<sheetView workbookViewId="0"/></sheetViews></chartsheet>' % MAIN})))
    # A sheet name that would start a line of its own in a log, where a build service reads "::" as a command.
    bad["log-line.xlsx"] = archive(entries(change(change(p, DATA, B2, '<c r="B2" t="b"><v>1</v></c>'),
                                                  WB, 'name="data"', 'name="x&#10;::error::%s"' % ("y" * 500))))
    # --- XML the reader must refuse ---
    doctype = change(p, SST, EGGS, "<t>&egg;</t>")
    bad["doctype.xlsx"] = archive(entries(change(doctype, SST, DECL, DECL + '<!DOCTYPE sst [<!ENTITY egg "鶏卵">]>')))
    bad["unknown-entity.xlsx"] = archive(entries(change(p, SST, EGGS, "<t>鶏&nbsp;卵</t>")))
    bad["bad-reference.xlsx"] = archive(entries(change(p, SST, EGGS, "<t>&#x110000;</t>")))
    bad["cdata.xlsx"] = archive(entries(change(p, SST, EGGS, "<t><![CDATA[鶏卵]]></t>")))
    bad["broken-xml.xlsx"] = archive(entries(change(p, DATA, '</row>\n<row r="3">', '\n<row r="3">')))
    bad["cut-xml.xlsx"] = archive(entries(dict(p, **{DATA: p[DATA][:p[DATA].index('<row r="3">')]})))
    sjis = p[SST].encode("utf-8").replace("鶏卵".encode("utf-8"), "鶏卵".encode("cp932"))
    bad["bad-utf8.xlsx"] = archive(entries(dict(p, **{SST: sjis})))
    bad["stray-string.xlsx"] = archive(entries(change(p, SST, EGGS, EGGS + "<note>new</note>")))
    ghost = change(p, WB, "</sheets>", '<sheet name="ghost" sheetId="9" r:id="rId9"/></sheets>')
    bad["sheet-outside.xlsx"] = archive(entries(change(
        ghost, RELS, "</Relationships>",
        '<Relationship Id="rId9" Type="%s/worksheet" Target="../../outside.xml"/></Relationships>' % REL)))
    bad["sheet-external.xlsx"] = archive(entries(change(
        ghost, RELS, "</Relationships>",
        '<Relationship Id="rId9" Type="%s/worksheet" Target="worksheets/sheet1.xml" TargetMode="External"/>'
        '</Relationships>' % REL)))
    # --- containers the reader must refuse ---
    bad["encrypted.xlsx"] = archive(with_entry(entries(p), SST, flags=0x6 | 0x1))  # the flag only: see README
    bad["zip64.xlsx"] = archive(entries(p), zip64=True)
    bad["method.xlsx"] = archive([entry(n, p[n], 12 if n == SST else 8) for n in ORDER])
    bad["duplicate-entry.xlsx"] = archive(entries(p) + [entry(DATA, p[DATA].replace("<v>324</v>", "<v>999</v>"))])
    # The entry holds 325 and its header the checksum of the sheet with 324: one flipped digit on the way.
    flipped = entries(change(p, DATA, "<v>324</v>", "<v>325</v>"))
    bad["bad-crc.xlsx"] = archive(with_entry(flipped, DATA, crc=zlib.crc32(p[DATA].encode("utf-8")) & 0xFFFFFFFF))
    big = (DECL + '<sst xmlns="%s">' % MAIN + " " * 21_000_000 + "</sst>").encode("utf-8")
    bad["bomb-declared.xlsx"] = archive(entries(dict(p, **{SST: big})))
    bad["bomb.xlsx"] = archive(with_entry(entries(dict(p, **{SST: big})), SST, size=400))  # the header lies
    bad["comment.xlsx"] = archive(entries(p), comment=b"a zip comment after the end record")
    bad["not-a-workbook.zip"] = archive([entry("hello.txt", "hello\n")])
    bad["page.html"] = ("<!DOCTYPE html>\n<html lang=\"ja\"><head><meta charset=\"utf-8\"><title>メンテナンス中</title></head>\n"
                        "<body><p>ただいまメンテナンス中です。</p><p>This page stands for an answer of 200 that is no workbook.</p></body></html>\n"
                        ).encode("utf-8")
    return good, bad


def second_opinion(name, data):
    """What Python's zipfile makes of the file: names and a CRC test, or the error it raises."""
    path = os.path.join(HERE, name)
    try:
        with zipfile.ZipFile(path) as z:
            first_bad = z.testzip()
            return "zipfile: %d entries, %s" % (len(z.namelist()), "all checksums right" if first_bad is None else "bad checksum in " + first_bad)
    except Exception as err:  # noqa: BLE001
        return "zipfile: %s: %s" % (type(err).__name__, str(err)[:60])


# ---------------------------------------------------------------------------------------------
# The real workbooks, cut down
# ---------------------------------------------------------------------------------------------


# Left out of the copies: the reader never opens these parts, and they describe the office that made
# the file (the network address of a printer, the program and its settings), not the prices.
LEFT_OUT = re.compile(rb"^(docProps/|xl/printerSettings/|xl/worksheets/_rels/|customXml/)")


def cut_real(src, dst_name, codes):
    """Copy the entries byte for byte, local header and padding included; only the table's own sheet loses rows."""
    b = open(src, "rb").read()
    sig, _, _, n, _, _, cd_off, comment_len = struct.unpack("<IHHHHIIH", b[-22:])
    assert sig == 0x06054B50 and comment_len == 0, "the end record is not the last 22 bytes"
    out, central, pos, kept, copied = bytearray(), bytearray(), cd_off, None, 0
    for _ in range(n):
        h = list(struct.unpack("<IHHHHHHIIIHHHHHII", b[pos:pos + 46]))
        assert h[0] == 0x02014B50
        name = b[pos + 46:pos + 46 + h[10]]
        tail = b[pos + 46 + h[10]:pos + 46 + h[10] + h[11] + h[12]]
        pos += 46 + h[10] + h[11] + h[12]
        if LEFT_OUT.match(name):
            continue
        copied += 1
        lo = h[16]
        lh = struct.unpack("<IHHHHHIIIHH", b[lo:lo + 30])
        start = lo + 30 + lh[9] + lh[10]
        head, packed = bytearray(b[lo:start]), b[start:start + h[8]]
        xml = zlib.decompress(packed, -15).decode("utf-8") if name.startswith(b"xl/worksheets/sheet") else ""
        if '<c r="J11"' in xml:  # the table has a heading in J11; the list of towns that some months add has four columns
            assert h[4] == 8 and kept is None
            xml, kept = keep_rows(xml, codes)
            data = xml.encode("utf-8")
            packed = deflate(data)
            h[7], h[8], h[9] = zlib.crc32(data) & 0xFFFFFFFF, len(packed), len(data)
            struct.pack_into("<III", head, 14, h[7], h[8], h[9])
        h[16] = len(out)
        out += head + packed
        central += struct.pack("<IHHHHHHIIIHHHHHII", *h) + name + tail
    start = len(out)
    out += central + struct.pack("<IHHHHIIH", 0x06054B50, 0, 0, copied, copied, len(central), start, 0)
    open(os.path.join(HERE, dst_name), "wb").write(out)
    return kept, hashlib.sha256(b).hexdigest(), len(b)


def keep_rows(xml, codes):
    """Rows 1 to 11 (title, notes, region codes, column headings) and the rows whose code cell, column J, holds a wanted code."""
    m = re.match(r"(.*<sheetData>)(.*)(</sheetData>.*)", xml, re.S)
    kept, found = [], []
    for row in re.finditer(r'<row r="(\d+)"[^>]*?(?:/>|>.*?</row>)', m.group(2), re.S):
        r = int(row.group(1))
        code = re.search(r'<c r="J%d"[^>]*><v>(\d+)</v></c>' % r, row.group(0))
        if r <= 11 or (code and code.group(1) in codes):
            kept.append(row.group(0))
            if r > 11:
                found.append((code.group(1), r))
    assert sorted(c for c, _ in found) == sorted(codes), (found, codes)
    return m.group(1) + "".join(kept) + m.group(3), found


def main():
    good, bad = hand_made()
    for name, data in list(good.items()) + list(bad.items()):
        open(os.path.join(HERE, name), "wb").write(data)
    print("%-24s %8s  %-12s  %s" % ("file", "bytes", "sha256", "what Python's zipfile says"))
    for name, data in list(good.items()) + list(bad.items()):
        opinion = second_opinion(name, data)
        if name in good:
            assert opinion.endswith("all checksums right"), (name, opinion)
        print("%-24s %8d  %s  %s" % (name, len(data), hashlib.sha256(data).hexdigest()[:12], opinion))
    if len(sys.argv) == 4:
        for src, dst, codes in ((sys.argv[1], "city-2026-11.xlsx", ["1021", "1303", "1341"]),
                                (sys.argv[2], "city-2026-11-part3.xlsx", ["7301"]),
                                (sys.argv[3], "city-2020-12.xlsx", ["1021", "1303", "1341"])):
            kept, sha, size = cut_real(src, dst, codes)
            data = open(os.path.join(HERE, dst), "rb").read()
            opinion = second_opinion(dst, data)
            assert opinion.endswith("all checksums right"), (dst, opinion)
            print("%-24s %8d  %s  %s | cut from a file of %d bytes, sha256 %s | item rows kept: %s"
                  % (dst, len(data), hashlib.sha256(data).hexdigest()[:12], opinion, size, sha, kept))


if __name__ == "__main__":
    main()
