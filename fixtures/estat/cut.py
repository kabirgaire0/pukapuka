#!/usr/bin/env python3
"""Cuts a listing page of e-Stat down to what the tests need: cut.py <page as it arrived> <fixture>

Kept, character for character: the title, the descriptions in the head (they name the city table on every
page, listed or not), and the list of results. The rest is the site's frame.
"""
import re
import sys

with open(sys.argv[1], encoding="utf-8", newline="") as f:
    page = f.read()
start = page.index('<section class="stat-search_result"')
section = page[start:page.index("</section>", start) + len("</section>")]
title = re.search(r"<title>.*?</title>", page, re.S)[0]
descriptions = re.findall(r'<meta (?:name|property)="(?:og:|twitter:)?description"[^<>]*>', page)
with open(sys.argv[2], "w", encoding="utf-8", newline="") as f:
    f.write('<!DOCTYPE html>\n<html lang="ja">\n<head>\n<meta charset="utf-8" />\n' + "\n".join(descriptions + [title])
            + "\n</head>\n<body>\n" + section + "\n</body>\n</html>\n")
