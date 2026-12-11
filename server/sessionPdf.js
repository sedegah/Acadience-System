const PAGE_W = 595.28;
const PAGE_H = 841.89;

const COLORS = {
  navy: [0.067, 0.102, 0.2],
  blue: [0.184, 0.373, 0.765],
  orange: [1, 0.42, 0.102],
  ink: [0.09, 0.13, 0.22],
  muted: [0.38, 0.43, 0.52],
  line: [0.87, 0.9, 0.95],
  canvas: [0.965, 0.975, 0.99],
  white: [1, 1, 1],
  green: [0.08, 0.55, 0.36],
  amber: [0.78, 0.48, 0.04],
  red: [0.72, 0.18, 0.18],
};

const font = (size, bold = false, italic = false) => `${bold ? "/F2" : italic ? "/F3" : "/F1"} ${size} Tf`;
const rgb = (color, stroke = false) => `${color.map((value) => value.toFixed(3)).join(" ")} ${stroke ? "RG" : "rg"}`;
const text = (value) =>
  String(value ?? "")
    .replace(/·/g, " - ")
    .replace(/[—–]/g, "-")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[^\x20-\x7E]/g, "-");

function label(value) {
  return String(value || "").replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function dateTime(value) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return `${date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })} · ${date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC`;
}

function shortTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

function makeDocument() {
  const pages = [];

  function newPage() {
    const stream = [];
    pages.push(stream);
    stream.push("q", `${rgb(COLORS.white)} 0 0 ${PAGE_W} ${PAGE_H} re f Q`);
    return stream;
  }

  function rect(stream, x, y, width, height, color) {
    stream.push("q", `${rgb(color)} ${x.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f Q`);
  }

  function rule(stream, x1, y1, x2, y2, color = COLORS.line, width = 0.7) {
    stream.push("q", `${rgb(color, true)} ${width} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`);
  }

  function write(stream, x, y, value, size = 10, options = {}) {
    const { bold = false, italic = false, color = COLORS.ink } = options;
    stream.push("BT", rgb(color), font(size, bold, italic), `${x.toFixed(2)} ${y.toFixed(2)} Td`, `(${text(value)}) Tj`, "ET");
  }

  return { pages, newPage, rect, rule, write };
}

function drawHeader(doc, stream, course, session, title) {
  doc.rect(stream, 0, PAGE_H - 118, PAGE_W, 118, COLORS.navy);
  doc.rect(stream, 0, PAGE_H - 123, PAGE_W, 5, COLORS.orange);
  doc.write(stream, 40, PAGE_H - 42, "ACADIENCE", 9, { bold: true, color: COLORS.orange });
  doc.write(stream, 40, PAGE_H - 82, title, 22, { bold: true, color: COLORS.white });
  doc.write(stream, 40, PAGE_H - 103, `${course.code} · ${course.name}`, 11, { color: COLORS.white });
  doc.write(stream, PAGE_W - 118, PAGE_H - 82, "ATTENDANCE", 9, { bold: true, color: COLORS.orange });
  doc.write(stream, PAGE_W - 100, PAGE_H - 103, shortTime(session.startsAt), 11, { color: COLORS.white });
}

function drawMeta(doc, stream, session, lecturerName) {
  const top = PAGE_H - 150;
  doc.rect(stream, 40, top - 78, PAGE_W - 80, 78, COLORS.canvas);
  doc.rect(stream, 40, top - 78, 4, 78, COLORS.blue);
  const cells = [
    ["DATE", dateTime(session.startsAt).split(" · ")[0]],
    ["STARTED", shortTime(session.startsAt)],
    ["ENDED", shortTime(session.endedAt)],
    ["LECTURER", lecturerName],
    ["LOCATION", session.venueName || "Lecturer location"],
  ];
  const cellWidth = (PAGE_W - 96) / cells.length;
  cells.forEach(([name, value], index) => {
    const x = 58 + index * cellWidth;
    doc.write(stream, x, top - 22, name, 7, { bold: true, color: COLORS.muted });
    doc.write(stream, x, top - 42, value, 9, { bold: true, color: COLORS.ink });
    if (index < cells.length - 1) doc.rule(stream, x + cellWidth - 10, top - 22, x + cellWidth - 10, top - 58, COLORS.line);
  });
}

function drawStats(doc, stream, session) {
  const y = PAGE_H - 268;
  const stats = [
    ["PRESENT", session.present, COLORS.green],
    ["LATE", session.late, COLORS.amber],
    ["FLAGGED", session.flagged, COLORS.blue],
    ["ABSENT", session.absent, COLORS.red],
    ["ATTENDANCE", `${session.attendanceRate ?? 0}%`, COLORS.ink],
  ];
  const gap = 10;
  const width = (PAGE_W - 80 - gap * (stats.length - 1)) / stats.length;
  stats.forEach(([name, value, color], index) => {
    const x = 40 + index * (width + gap);
    doc.rect(stream, x, y, width, 54, COLORS.white);
    doc.rule(stream, x, y + 53, x + width, y + 53, COLORS.line);
    doc.write(stream, x + 12, y + 38, name, 7, { bold: true, color: COLORS.muted });
    doc.write(stream, x + 12, y + 13, String(value), 18, { bold: true, color });
  });
  return y;
}

function drawTableHeader(doc, stream, y) {
  doc.rect(stream, 40, y - 22, PAGE_W - 80, 22, COLORS.navy);
  const columns = [
    ["STUDENT", 52],
    ["ID", 300],
    ["STATUS", 390],
    ["CHECK-IN", 468],
  ];
  columns.forEach(([name, x]) => doc.write(stream, x, y - 15, name, 7, { bold: true, color: COLORS.white }));
  return y - 22;
}

function drawRow(doc, stream, row, y, index) {
  if (index % 2 === 0) doc.rect(stream, 40, y - 24, PAGE_W - 80, 24, COLORS.canvas);
  doc.rule(stream, 40, y - 24, PAGE_W - 40, y - 24, COLORS.line, 0.4);
  const statusColor = row.status === "present" ? COLORS.green : row.status === "late" ? COLORS.amber : row.status === "flagged" ? COLORS.blue : COLORS.red;
  doc.write(stream, 52, y - 15, row.name.slice(0, 38), 9, { bold: true, color: COLORS.ink });
  doc.write(stream, 300, y - 15, row.studentId || "—", 9, { color: COLORS.muted });
  doc.write(stream, 390, y - 15, label(row.status), 8, { bold: true, color: statusColor });
  doc.write(stream, 468, y - 15, shortTime(row.checkedInAt), 8, { color: COLORS.muted });
  return y - 24;
}

function drawFooter(doc, stream, page, total) {
  doc.rule(stream, 40, 44, PAGE_W - 40, 44, COLORS.line, 0.6);
  doc.write(stream, 40, 27, "Acadience · Attendance, intelligently verified.", 8, { color: COLORS.muted });
  doc.write(stream, PAGE_W - 100, 27, `Page ${page} of ${total}`, 8, { color: COLORS.muted });
}

export function buildAttendancePdf({ session, course, records, absentees = [], lecturerName = "Lecturer" }) {
  const doc = makeDocument();
  const seenStudentIds = new Set(
    records.map((r) => String(r.studentId || r.studentNumber || "").trim().toLowerCase()).filter(Boolean),
  );
  const seenNames = new Set(
    records.map((r) => String(r.studentName || "").trim().toLowerCase()).filter(Boolean),
  );
  const uniqueAbsentees = absentees.filter((student) => {
    const idKey = String(student.id || student.studentId || "").trim().toLowerCase();
    const nameKey = String(student.fullName || "").trim().toLowerCase();
    if (idKey && seenStudentIds.has(idKey)) return false;
    if (!idKey && nameKey && seenNames.has(nameKey)) return false;
    return true;
  });
  const rows = [
    ...records.map((record) => ({
      name: record.studentName || "Student",
      studentId: record.studentNumber || "",
      status: record.status || "present",
      checkedInAt: record.checkedInAt,
    })),
    ...uniqueAbsentees.map((student) => ({
      name: student.fullName || "Student",
      studentId: student.studentId || "",
      status: "absent",
      checkedInAt: null,
    })),
  ].sort((a, b) => String(a.name).localeCompare(String(b.name)));

  const rowsPerPage = 20;
  const totalPages = Math.max(1, Math.ceil(rows.length / rowsPerPage));
  for (let pageIndex = 0; pageIndex < totalPages; pageIndex += 1) {
    const stream = doc.newPage();
    drawHeader(doc, stream, course, session, "Attendance report");
    drawMeta(doc, stream, session, lecturerName);
    drawStats(doc, stream, session);
    let cursor = drawTableHeader(doc, stream, PAGE_H - 300);
    const start = pageIndex * rowsPerPage;
    const pageRows = rows.slice(start, start + rowsPerPage);
    pageRows.forEach((row, rowIndex) => {
      cursor = drawRow(doc, stream, row, cursor, rowIndex);
    });
    if (!pageRows.length) doc.write(stream, 52, cursor - 18, "No attendance records for this session.", 10, { color: COLORS.muted });
    drawFooter(doc, stream, pageIndex + 1, totalPages);
  }

  const objects = [];
  const addObject = (content) => {
    objects.push(content);
    return objects.length;
  };
  const catalogId = addObject("<< /Type /Catalog /Pages 2 0 R >>");
  const pagesId = addObject(""); // filled after page ids are known
  const f1 = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const f2 = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const f3 = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>");
  const pageIds = [];
  doc.pages.forEach((stream) => {
    const content = stream.join("\n");
    const contentId = addObject(`<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`);
    const pageId = addObject(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  });
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let output = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(output, "latin1"));
    output += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefStart = Buffer.byteLength(output, "latin1");
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => {
    output += `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  output += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return Buffer.from(output, "latin1");
}


