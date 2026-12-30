#!/usr/bin/env python3
"""Writes a seed file: the months of a Tokyo price that exist only as .xls workbooks.

It is run once, by hand, and downloads nothing itself. README.md beside it has the commands.

    listings                                       the listing pages to fetch
    workbooks <folder> <item code>                 the workbooks to fetch, found on those pages
    write <folder> <series id> <item code> <out>   reads the workbooks, checks them, writes the seed

The first two print a line for each file: its name in <folder>, and its address. Whatever does not
look as expected ends the script with a message, and nothing is written.
"""
import datetime
import hashlib
import html
import json
import os
import re
import struct
import sys
import unicodedata

MONTHS = ["2019-%02d" % m for m in range(1, 13)] + ["2020-%02d" % m for m in range(1, 12)]
# The second table is the survey's own list of Tokyo prices. An issue holds thirteen months, so two hold all of ours.
CHECK_ISSUES = ["2019-12", "2020-12"]

CITY_TABLE = "主要品目の都市別小売価格"
SOURCE_ID = "00200571 / city table / item %s / area 13100"  # as in series-list.ts: survey, table, item, Tokyo
TOKYO_TABLE = "主要品目の東京都区部小売価格"
SITE = "https://www.e-stat.go.jp/stat-search/"
MONTH_CODES = ("11010301 11010302 11010303 12040604 12040605 12040606 "
               "23070907 23070908 23070909 24101210 24101211 24101212").split()


def main():
    command, args = (sys.argv + [""])[1], sys.argv[2:]
    if command == "listings" and not args:
        for month in sorted(set(MONTHS + CHECK_ISSUES)):
            print(month + ".html", listing_url(month))
    elif command == "workbooks" and len(args) == 2:
        folder, code = args
        wanted = [(month, CITY_TABLE) for month in MONTHS] + [(issue, TOKYO_TABLE) for issue in CHECK_ISSUES]
        for month, table in wanted:
            file_id, _ = find_workbook(folder, month, table, code)
            print(file_id + ".xls", file_url(file_id))
    elif command == "write" and len(args) == 4:
        write(*args)
    else:
        sys.exit(__doc__)


def write(folder, series_id, code, out):
    points, files, definitions, revisions = [], [], {}, set()
    for month in MONTHS:
        file_id, listed = find_workbook(folder, month, CITY_TABLE, code)
        data = contents(folder, file_id + ".xls")
        price, definition, revised = city_price(only_sheet(data, month), month, code)
        points.append([month, price])
        definitions.setdefault(definition, month)
        revisions |= {revised} - {None}
        files.append({"month": month, "url": file_url(file_id), "listed": listed, "sha256": hashlib.sha256(data).hexdigest()})
    # The survey prints the month of a revision beside the item, for about a year. One from before our first month is no change.
    if len(definitions) != 1 or any(revised > MONTHS[0] for revised in revisions):
        sys.exit("the survey changed the item within these months: %s, revised %s" % (definitions, sorted(revisions)))

    second = {}
    for issue in CHECK_ISSUES:
        file_id, _ = find_workbook(folder, issue, TOKYO_TABLE, code)
        for month, price in tokyo_prices(only_sheet(contents(folder, file_id + ".xls"), issue), issue, code).items():
            if second.setdefault(month, price) != price:
                sys.exit("%s: the two issues of the second table differ" % month)
    differ = ["%s: %s here, %s there" % (month, price, second.get(month)) for month, price in points if second.get(month) != price]
    if differ:
        sys.exit("the second table does not agree; " + "; ".join(differ))

    seed = {
        "contract": 1,
        "id": series_id,
        "source_id": SOURCE_ID % code,
        "points": points,
        "files": files,
        "read_with": "pipeline/seed/read_xls_months.py",
        "read_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "checked_against": "Table 2 of the same survey (%s), issues of %s: %d of %d months agree"
                           % (TOKYO_TABLE, " and ".join(CHECK_ISSUES), len(points) - len(differ), len(points)),
    }
    with open(out, "w", encoding="utf-8") as f:
        f.write(to_text(seed))
    (name, unit), = definitions
    print("%s: %d months, item %s %s, %s; revisions printed beside it: %s" % (out, len(points), code, name, unit, sorted(revisions) or "none"))
    print(seed["checked_against"])


# --- The listing pages -----------------------------------------------------------------------

def listing_url(month):
    year, number = month.split("-")
    return (SITE + "files?page=1&layout=datalist&cycle=1&toukei=00200571&tstat=000000680001&tclass1val=0"
            "&year=%s0&month=%s&result_back=1" % (year, MONTH_CODES[int(number) - 1]))


def file_url(file_id):
    return SITE + "file-download?statInfId=%s&fileKind=0" % file_id


def find_workbook(folder, month, table, code):
    """The id and the listed date of the workbook that holds an item, from a month's listing page."""
    page = contents(folder, month + ".html").decode("utf-8")
    year, number = (int(part) for part in month.split("-"))
    found = []
    for article in re.findall(r'<article class="stat-dataset_list-item">(.*?)</article>', page, re.S):
        text = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", article)).split())
        codes = re.search(r"「(\d{4}) .*?」～「(\d{4}) ", text)  # lazy, because a title may hold brackets inside brackets
        if table + "【" not in text or not codes or not int(codes[1]) <= int(code) <= int(codes[2]):
            continue
        file_id = re.search(r"statInfId=(\d{12})&(?:amp;)?fileKind=0", article)
        listed = re.search(r"公開（更新）日 (\d{4}-\d\d-\d\d)", text)
        if not file_id or not listed or "調査年月 %d年%d月 " % (year, number) not in text:
            sys.exit("%s: an entry of the listing page is not as expected: %s" % (month, text[:200]))
        found.append((int(codes[2]) - int(codes[1]), file_id[1], listed[1]))
    if not found or (table == CITY_TABLE and len(found) != 1):
        sys.exit("%s: %d workbooks of %s hold item %s" % (month, len(found), table, code))
    # The second table has a part for fresh food, 1101 to 9183, that seems to hold every item. The narrow one is ours.
    return min(found)[1:]


# --- The sheets ------------------------------------------------------------------------------

def city_price(rows, month, code):
    """Tokyo's price of an item, its name and unit, and the month of its last revision if the sheet prints one. Everything is found by its label."""
    what = "city table of " + month
    code_row, code_col = only_cell(rows, "銘柄符号", what)
    _, name_col = only_cell(rows, "品目", what)
    _, unit_col = only_cell(rows, "単位", what)
    _, tokyo_col = only_cell(rows, "東京都区部", what)
    _, revised_col = only_cell(rows, "銘柄改正年月", what)
    headings = [re.fullmatch(r"(\d{4})年(\d{1,2})月", label(row.get(name_col, ""))) for row in rows.values()]
    headings = {"%s-%02d" % (m[1], int(m[2])) for m in headings if m}
    if headings != {month}:
        sys.exit("%s: the sheet is headed %s" % (what, sorted(headings)))
    items = [row for r, row in rows.items() if r > code_row and label(row.get(code_col, "")) == code]
    if len(items) != 1:
        sys.exit("%s: %d rows for item %s" % (what, len(items), code))
    name, unit, mark = (label(items[0].get(c, "")) for c in (name_col, unit_col, revised_col))
    revised = re.fullmatch(r"(\d{4})\.(\d{1,2})", mark)
    if mark and not revised:
        sys.exit("%s: %s is no month of a revision" % (what, mark))
    return whole_number(items[0].get(tokyo_col), what), (name, unit), "%s-%02d" % (revised[1], int(revised[2])) if revised else None


def tokyo_prices(rows, issue, code):
    """The thirteen months of an item in one issue of the second table: items across, months down."""
    what = "second table, issue of " + issue
    code_row, month_col = only_cell(rows, "年月", what)
    columns = [c for c, value in rows[code_row].items() if c > month_col and label(value) == code]
    if len(columns) != 1:
        sys.exit("%s: %d columns for item %s" % (what, len(columns), code))
    prices, year = {}, None
    for r in sorted(r for r in rows if r > code_row):
        m = re.fullmatch(r"(?:(\d{4})年)?(\d{1,2})月?", label(rows[r].get(month_col, "")))
        if not m:
            continue
        year = m[1] or year  # written on the first row and in January only
        month = "%s-%02d" % (year, int(m[2]))
        if month in prices:
            sys.exit("%s: %s twice" % (what, month))
        prices[month] = whole_number(rows[r].get(columns[0]), what + ", " + month)
    if len(prices) != 13 or max(prices) != issue:
        sys.exit("%s: holds %s" % (what, sorted(prices)))
    return prices


def only_sheet(data, what):
    stream, sheets, strings = load(data)
    if len(sheets) != 1:
        sys.exit("%s: %d sheets, one was expected" % (what, len(sheets)))
    rows = {}
    for (r, c), value in sheet_cells(stream, sheets[0][1], strings).items():
        rows.setdefault(r, {})[c] = value
    return rows


def only_cell(rows, text, what):
    places = [(r, c) for r, row in rows.items() for c, value in row.items() if isinstance(value, str) and label(value) == text]
    if len(places) != 1:
        sys.exit("%s: %d cells say %s, one was expected" % (what, len(places), text))
    return places[0]


def label(value):
    """A cell as it is compared: full-width digits made plain, no spaces, a whole number without its point."""
    if isinstance(value, float) and value == int(value):
        return str(int(value))
    return "".join(unicodedata.normalize("NFKC", str(value)).split())


def whole_number(value, what):
    if not isinstance(value, float) or value != int(value) or value <= 0:
        sys.exit("%s: %r is not a price in whole yen" % (what, value))
    return int(value)


# --- Files -----------------------------------------------------------------------------------

def contents(folder, name):
    with open(os.path.join(folder, name), "rb") as f:
        return f.read()


def to_text(value):
    """The form of every data file, as pipeline/json.ts writes it: a list of single values stands on one line."""
    text = json.dumps(value, ensure_ascii=False, indent=2)
    return re.sub(r"\[\n\s+([^\[\]{}]*?)\n\s+\]", lambda m: "[" + re.sub(r",\n\s+", ", ", m[1]) + "]", text) + "\n"


# --- The reader for .xls ---------------------------------------------------------------------
# Copied in from the project's own tools/xls_dump.py on 2026-12-30, unchanged but for load(), which
# takes the bytes of a file and not its path, so that the checksum is of the very bytes that were read.


def read_ole_stream(data, names=("Workbook", "Book")):
    if data[:8] != b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
        raise ValueError("not an OLE2 file")
    sec_shift, mini_shift = struct.unpack_from("<HH", data, 30)
    sec = 1 << sec_shift
    n_fat, dir_start = struct.unpack_from("<II", data, 44)
    mini_cutoff, minifat_start, n_minifat, difat_start, n_difat = struct.unpack_from("<IIIII", data, 56)

    def sector(i):
        off = 512 + i * sec if sec == 512 else (i + 1) * sec
        return data[off:off + sec]

    difat = list(struct.unpack_from("<109I", data, 76))
    nxt = difat_start
    for _ in range(n_difat):
        if nxt >= 0xFFFFFFFC:
            break
        s = sector(nxt)
        vals = struct.unpack("<%dI" % (sec // 4), s)
        difat.extend(vals[:-1])
        nxt = vals[-1]
    fat = []
    for s in difat[:n_fat] if n_fat <= len(difat) else difat:
        if s >= 0xFFFFFFFC:
            continue
        fat.extend(struct.unpack("<%dI" % (sec // 4), sector(s)))

    def chain(start, limit=10 ** 7):
        out = []
        i = start
        seen = 0
        while i < 0xFFFFFFFC and seen < limit:
            out.append(sector(i))
            i = fat[i]
            seen += 1
        return b"".join(out)

    directory = chain(dir_start)
    entries = []
    for off in range(0, len(directory), 128):
        e = directory[off:off + 128]
        if len(e) < 128:
            break
        nlen = struct.unpack_from("<H", e, 64)[0]
        name = e[:max(nlen - 2, 0)].decode("utf-16-le", "replace")
        etype = e[66]
        start, size = struct.unpack_from("<II", e, 116)
        entries.append((name, etype, start, size))
    root = next((x for x in entries if x[1] == 5), None)
    for want in names:
        for name, etype, start, size in entries:
            if etype == 2 and name == want:
                if size >= mini_cutoff:
                    return chain(start)[:size]
                # small stream: lives in the mini stream
                mini = chain(root[2])[:root[3]]
                minifat_raw = chain(minifat_start)
                minifat = struct.unpack("<%dI" % (len(minifat_raw) // 4), minifat_raw)
                msz = 1 << mini_shift
                out = []
                i = start
                while i < 0xFFFFFFFC:
                    out.append(mini[i * msz:(i + 1) * msz])
                    i = minifat[i]
                return b"".join(out)[:size]
    raise ValueError("no Workbook stream; streams: %r" % [x[0] for x in entries])


def records(stream, pos=0):
    n = len(stream)
    while pos + 4 <= n:
        rid, rlen = struct.unpack_from("<HH", stream, pos)
        yield pos, rid, stream[pos + 4:pos + 4 + rlen]
        pos += 4 + rlen


class Chunks:
    """Reads across SST + CONTINUE record boundaries."""

    def __init__(self, chunks):
        self.chunks = chunks
        self.ci = 0
        self.off = 0

    def _advance(self):
        self.ci += 1
        self.off = 0

    def at_end(self):
        return self.ci >= len(self.chunks) or (self.ci == len(self.chunks) - 1 and self.off >= len(self.chunks[self.ci]))

    def read(self, n):
        out = b""
        while n > 0:
            if self.ci >= len(self.chunks):
                raise EOFError
            cur = self.chunks[self.ci]
            take = cur[self.off:self.off + n]
            out += take
            self.off += len(take)
            n -= len(take)
            if n > 0:
                self._advance()
        return out

    def read_chars(self, nchars, wide):
        parts = []
        while nchars > 0:
            if self.ci >= len(self.chunks):
                raise EOFError
            cur = self.chunks[self.ci]
            avail = len(cur) - self.off
            if avail <= 0:
                self._advance()
                if self.ci >= len(self.chunks):
                    raise EOFError
                # a continued string starts with a fresh option byte
                wide = bool(self.chunks[self.ci][0] & 1)
                self.off = 1
                continue
            width = 2 if wide else 1
            can = min(nchars, avail // width)
            if can == 0:
                # odd byte left; should not happen in valid files
                self._advance()
                wide = bool(self.chunks[self.ci][0] & 1)
                self.off = 1
                continue
            raw = cur[self.off:self.off + can * width]
            parts.append(raw.decode("utf-16-le", "replace") if wide else raw.decode("latin-1"))
            self.off += can * width
            nchars -= can
        return "".join(parts)


def parse_sst(chunks):
    rd = Chunks(chunks)
    total, unique = struct.unpack("<II", rd.read(8))
    out = []
    for _ in range(unique):
        if rd.ci < len(rd.chunks) and rd.off >= len(rd.chunks[rd.ci]):
            rd._advance()
        nchars = struct.unpack("<H", rd.read(2))[0]
        flags = rd.read(1)[0]
        wide = bool(flags & 1)
        runs = struct.unpack("<H", rd.read(2))[0] if flags & 8 else 0
        ext = struct.unpack("<I", rd.read(4))[0] if flags & 4 else 0
        s = rd.read_chars(nchars, wide)
        if runs:
            rd.read(4 * runs)
        if ext:
            rd.read(ext)
        out.append(s)
    return out


def rk_value(rk):
    if rk & 2:
        v = rk >> 2
        if v & 0x20000000:
            v -= 0x40000000
        v = float(v)
    else:
        v = struct.unpack("<d", struct.pack("<Q", (rk & 0xFFFFFFFC) << 32))[0]
    return v / 100.0 if rk & 1 else v


def short_string(buf, off, len_bytes=1):
    n = buf[off] if len_bytes == 1 else struct.unpack_from("<H", buf, off)[0]
    off += len_bytes
    flags = buf[off]
    off += 1
    if flags & 1:
        return buf[off:off + 2 * n].decode("utf-16-le", "replace")
    return buf[off:off + n].decode("latin-1")


def load(data):
    stream = read_ole_stream(data)
    sheets = []
    sst = []
    recs = list(records(stream))
    i = 0
    while i < len(recs):
        pos, rid, body = recs[i]
        if rid == 0x0085:
            off = struct.unpack_from("<I", body, 0)[0]
            sheets.append((short_string(body, 6), off))
        elif rid == 0x00FC:
            chunks = [body]
            j = i + 1
            while j < len(recs) and recs[j][1] == 0x003C:
                chunks.append(recs[j][2])
                j += 1
            sst = parse_sst(chunks)
            i = j - 1
        elif rid == 0x000A and sheets:
            break
        i += 1
    return stream, sheets, sst


def sheet_cells(stream, offset, sst):
    cells = {}
    last_formula = None
    depth = 0
    for pos, rid, body in records(stream, offset):
        if rid == 0x0809:
            depth += 1
        elif rid == 0x000A:
            depth -= 1
            if depth <= 0:
                break
        elif rid == 0x00FD:
            r, c, xf, idx = struct.unpack_from("<HHHI", body, 0)
            cells[(r, c)] = sst[idx] if idx < len(sst) else ""
        elif rid == 0x0203:
            r, c, xf = struct.unpack_from("<HHH", body, 0)
            cells[(r, c)] = struct.unpack_from("<d", body, 6)[0]
        elif rid == 0x027E:
            r, c, xf, rk = struct.unpack_from("<HHHI", body, 0)
            cells[(r, c)] = rk_value(rk)
        elif rid == 0x00BD:
            r, c0 = struct.unpack_from("<HH", body, 0)
            n = (len(body) - 6) // 6
            for k in range(n):
                xf, rk = struct.unpack_from("<HI", body, 4 + 6 * k)
                cells[(r, c0 + k)] = rk_value(rk)
        elif rid == 0x0204:
            r, c, xf = struct.unpack_from("<HHH", body, 0)
            cells[(r, c)] = short_string(body, 6, 2)
        elif rid == 0x0006:
            r, c, xf = struct.unpack_from("<HHH", body, 0)
            res = body[6:14]
            if res[6:8] == b"\xff\xff":
                last_formula = (r, c) if res[0] == 0 else None
                if res[0] != 0:
                    cells[(r, c)] = ""
            else:
                cells[(r, c)] = struct.unpack("<d", res)[0]
        elif rid == 0x0207 and last_formula:
            cells[last_formula] = short_string(body, 0, 2)
            last_formula = None
    return cells


if __name__ == "__main__":
    main()
