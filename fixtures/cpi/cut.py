"""Cuts e-Stat's file of the price index to the columns we read and one we do not. All its months stay.
    python3 -I cut.py <downloaded file> cpi-1970-2026.csv"""
import csv, io, sys
KEEP = "0001 0002 0003 0045 0054 0060 0082 0107 0111 0118 0122 0145 0163 0164".split()
text = open(sys.argv[1], "rb").read().decode("cp932")
rows = list(csv.reader(io.StringIO(text, newline="")))
columns = [0] + [rows[2].index(code) for code in KEEP]
out = io.StringIO(newline="")
csv.writer(out, lineterminator="\r\n").writerows([[row[i] for i in columns] for row in rows])
open(sys.argv[2], "wb").write(out.getvalue().encode("cp932"))
