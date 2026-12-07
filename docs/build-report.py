#!/usr/bin/env python3
"""Chuyển docs/HUONG-DAN-XAY-DUNG.md → docs/BAO-CAO-BEP-AM.docx (Times New Roman 13, có ảnh, bảng, code).
Chạy: python3 docs/build-report.py
"""
import re
from pathlib import Path
from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

HERE = Path(__file__).parent
SRC = HERE / "HUONG-DAN-XAY-DUNG.md"
OUT = HERE / "BAO-CAO-BEP-AM.docx"

doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Cm(21), Cm(29.7)
sec.left_margin, sec.right_margin, sec.top_margin, sec.bottom_margin = Cm(3), Cm(2), Cm(2), Cm(2)


def set_font(style, size, bold=None, color=None):
    style.font.name = "Times New Roman"
    rf = style.element.rPr.rFonts
    for a in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme"):
        rf.attrib.pop(qn(a), None)
    for a in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
        rf.set(qn(a), "Times New Roman")
    style.font.size = Pt(size)
    if bold is not None:
        style.font.bold = bold
    if color:
        style.font.color.rgb = RGBColor.from_string(color)


set_font(doc.styles["Normal"], 13)
doc.styles["Normal"].paragraph_format.space_after = Pt(4)
doc.styles["Normal"].paragraph_format.line_spacing = 1.3
for name, size in [("Heading 1", 16), ("Heading 2", 14), ("Heading 3", 13), ("Title", 20)]:
    set_font(doc.styles[name], size, bold=True, color="000000")

INLINE = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`)")


def add_runs(p, text):
    for part in INLINE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            p.add_run(part[2:-2].replace("`", "")).bold = True
        elif part.startswith("`") and part.endswith("`"):
            r = p.add_run(part[1:-1])
            r.font.name = "Consolas"
            r.font.size = Pt(11)
        else:
            p.add_run(part)


def add_table(rows):
    rows = [[c.strip() for c in r.strip().strip("|").split("|")] for r in rows]
    rows = [r for r in rows if not all(re.fullmatch(r":?-+:?", c) for c in r)]
    t = doc.add_table(rows=len(rows), cols=len(rows[0]))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, r in enumerate(rows):
        for j, c in enumerate(r[: len(rows[0])]):
            cell = t.cell(i, j)
            cell.text = ""
            add_runs(cell.paragraphs[0], c)
            for run in cell.paragraphs[0].runs:
                run.font.size = Pt(11.5)
                if i == 0:
                    run.bold = True
    doc.add_paragraph()


fig = 0
lines = SRC.read_text(encoding="utf-8").splitlines()
i = 0
first_h1 = True
while i < len(lines):
    line = lines[i]
    if line.startswith("```"):
        code = []
        i += 1
        while i < len(lines) and not lines[i].startswith("```"):
            code.append(lines[i])
            i += 1
        p = doc.add_paragraph()
        p.paragraph_format.left_indent = Cm(0.5)
        r = p.add_run("\n".join(code))
        r.font.name = "Consolas"
        r.font.size = Pt(10)
        i += 1
        continue
    if line.startswith("|"):
        block = []
        while i < len(lines) and lines[i].startswith("|"):
            block.append(lines[i])
            i += 1
        add_table(block)
        continue
    m = re.match(r"!\[(.*?)\]\((.*?)\)", line)
    if m:
        img = HERE / m.group(2)
        if img.exists():
            fig += 1
            from PIL import Image
            w, h = Image.open(img).size
            width = 15.5 if "375" not in img.name else 7.0
            width = min(width, 21.0 * w / h)  # không cao quá 21cm
            doc.add_picture(str(img), width=Cm(width))
            doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
            cap = doc.add_paragraph(f"Hình {fig}. {m.group(1)}")
            cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
            cap.runs[0].italic = True
            cap.runs[0].font.size = Pt(11.5)
        i += 1
        continue
    if line.startswith("# "):
        if not first_h1 or "BÁO CÁO" not in line:
            if not first_h1:
                doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
            doc.add_heading(line[2:], level=1)
        else:
            t = doc.add_paragraph()
            t.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r = t.add_run(line[2:])
            r.bold = True
            r.font.size = Pt(16)
        first_h1 = False
    elif line.startswith("## "):
        h = doc.add_heading(line[3:], level=2)
        if i < 6:
            h.alignment = WD_ALIGN_PARAGRAPH.CENTER
    elif line.startswith("### "):
        doc.add_heading(line[4:], level=3)
    elif line.strip() == "---":
        pass
    elif re.match(r"^\s*- ", line):
        p = doc.add_paragraph(style="List Bullet")
        add_runs(p, re.sub(r"^\s*- ", "", line))
    elif re.match(r"^\s*\d+\. ", line):
        p = doc.add_paragraph(style="List Number")
        add_runs(p, re.sub(r"^\s*\d+\. ", "", line))
    elif line.strip():
        p = doc.add_paragraph()
        add_runs(p, line.strip())
        p.paragraph_format.first_line_indent = Cm(1) if not line.startswith("**") else None
    i += 1

doc.save(OUT)
print(f"→ {OUT.name}: {fig} hình")
