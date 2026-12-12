type ReportRecord = {
  studentName?: string;
  studentNumber?: string;
  status?: string;
  checkedInAt?: string | null;
};

type ReportData = {
  session: {
    courseCode?: string;
    courseName?: string;
    startsAt?: string;
    endsAt?: string;
    endedAt?: string | null;
    venueName?: string;
    lecturerName?: string;
    radiusM?: number;
    present?: number;
    late?: number;
    flagged?: number;
    absent?: number;
    attendanceRate?: number;
    enrolled?: number;
  };
  course: { code: string; name: string };
  records: ReportRecord[];
  absentees: { fullName: string; studentId?: string }[];
  generatedAt?: string;
};

const NAVY = "#0E1B2E";
const BLUE = "#2F5FC4";
const ORANGE = "#FF6B1A";
const INK = "#17213A";
const MUTED = "#667085";
const LINE = "#DFE7F5";
const CANVAS = "#F4F7FC";
const W = 794;
const H = 1123;
const SCALE = 2;

function dateLabel(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function timeLabel(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function fit(ctx: CanvasRenderingContext2D, value: string, maxWidth: number) {
  if (ctx.measureText(value).width <= maxWidth) return value;
  let text = value;
  while (text.length > 1 && ctx.measureText(`${text}…`).width > maxWidth) text = text.slice(0, -1);
  return `${text}…`;
}

function drawRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number, color: string) {
  ctx.beginPath();
  ctx.fillStyle = color;
  ctx.roundRect(x, y, width, height, radius);
  ctx.fill();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function drawHeader(ctx: CanvasRenderingContext2D, data: ReportData, page: number, total: number, logo: HTMLImageElement | null) {
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, W, 132);
  ctx.fillStyle = ORANGE;
  ctx.fillRect(0, 132, W, 6);
  if (logo) ctx.drawImage(logo, 40, 30, 40, 40);
  ctx.fillStyle = ORANGE;
  ctx.font = '700 12px "Bricolage Grotesque", sans-serif';
  ctx.fillText("ACADIENCE", 92, 48);
  ctx.fillStyle = "#B9C8DE";
  ctx.font = '500 10px "Bricolage Grotesque", sans-serif';
  ctx.fillText("Attendance, intelligently verified.", 92, 64);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '700 30px "Bricolage Grotesque", sans-serif';
  ctx.fillText("Attendance report", 40, 102);
  ctx.fillStyle = ORANGE;
  ctx.font = '700 11px "Bricolage Grotesque", sans-serif';
  ctx.fillText("ATTENDANCE", 646, 48);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '600 12px "Bricolage Grotesque", sans-serif';
  ctx.fillText(timeLabel(data.session.startsAt), 646, 66);
  ctx.fillStyle = "#B9C8DE";
  ctx.font = '500 10px "Bricolage Grotesque", sans-serif';
  ctx.fillText(`Page ${page} of ${total}`, 666, 112);
}

function drawMeta(ctx: CanvasRenderingContext2D, data: ReportData) {
  drawRoundRect(ctx, 40, 160, W - 80, 86, 10, CANVAS);
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(40, 160, W - 80, 86, 10);
  ctx.stroke();
  const cells = [
    ["DATE", dateLabel(data.session.startsAt)],
    ["STARTED", `${timeLabel(data.session.startsAt)} UTC`],
    ["ENDED", `${timeLabel(data.session.endedAt || data.session.endsAt)} UTC`],
    ["LECTURER", data.session.lecturerName || "Lecturer"],
    ["LOCATION", data.session.venueName || "Lecturer location"],
  ];
  const col = (W - 96) / cells.length;
  cells.forEach(([label, value], index) => {
    const x = 56 + index * col;
    ctx.fillStyle = MUTED;
    ctx.font = '700 8px "Bricolage Grotesque", sans-serif';
    ctx.fillText(label, x, 186);
    ctx.fillStyle = INK;
    ctx.font = '650 11px "Bricolage Grotesque", sans-serif';
    ctx.fillText(fit(ctx, value, col - 22), x, 207);
    if (index < cells.length - 1) {
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + col - 12, 178);
      ctx.lineTo(x + col - 12, 226);
      ctx.stroke();
    }
  });
}

function drawStats(ctx: CanvasRenderingContext2D, data: ReportData) {
  const stats = [
    ["PRESENT", data.session.present || 0, "#0E8C5B"],
    ["LATE", data.session.late || 0, "#B77905"],
    ["FLAGGED", data.session.flagged || 0, BLUE],
    ["ABSENT", data.session.absent || data.absentees.length || 0, "#B83232"],
    ["ATTENDANCE", `${data.session.attendanceRate || 0}%`, INK],
  ];
  const gap = 10;
  const width = (W - 80 - gap * 4) / 5;
  stats.forEach(([label, value, color], index) => {
    const x = 40 + index * (width + gap);
    drawRoundRect(ctx, x, 270, width, 64, 9, "#FFFFFF");
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, 270, width, 64, 9);
    ctx.stroke();
    ctx.fillStyle = MUTED;
    ctx.font = '700 8px "Bricolage Grotesque", sans-serif';
    ctx.fillText(String(label), x + 13, 292);
    ctx.fillStyle = String(color);
    ctx.font = '700 22px "Bricolage Grotesque", sans-serif';
    ctx.fillText(String(value), x + 13, 320);
  });
}

function drawTableHeader(ctx: CanvasRenderingContext2D, y: number) {
  drawRoundRect(ctx, 40, y, W - 80, 28, 6, NAVY);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '700 8px "Bricolage Grotesque", sans-serif';
  ctx.fillText("STUDENT", 54, y + 18);
  ctx.fillText("STUDENT ID", 410, y + 18);
  ctx.fillText("STATUS", 535, y + 18);
  ctx.fillText("CHECK-IN", 648, y + 18);
}

function drawRow(ctx: CanvasRenderingContext2D, row: { name: string; id: string; status: string; time?: string | null }, y: number, index: number) {
  if (index % 2 === 0) ctx.fillStyle = CANVAS, ctx.fillRect(40, y, W - 80, 29);
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(40, y + 29);
  ctx.lineTo(W - 40, y + 29);
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = '650 10px "Bricolage Grotesque", sans-serif';
  ctx.fillText(fit(ctx, row.name, 330), 54, y + 19);
  ctx.fillStyle = MUTED;
  ctx.font = '500 9px "Bricolage Grotesque", sans-serif';
  ctx.fillText(row.id || "—", 410, y + 19);
  const color = row.status === "present" ? "#0E8C5B" : row.status === "late" ? "#B77905" : row.status === "flagged" ? BLUE : "#B83232";
  ctx.fillStyle = color;
  ctx.font = '700 9px "Bricolage Grotesque", sans-serif';
  ctx.fillText(row.status.charAt(0).toUpperCase() + row.status.slice(1), 535, y + 19);
  ctx.fillStyle = MUTED;
  ctx.font = '500 9px "Bricolage Grotesque", sans-serif';
  ctx.fillText(row.time ? timeLabel(row.time) : "—", 648, y + 19);
}

export async function downloadAttendancePdf(data: ReportData) {
  try { await document.fonts.load('700 30px "Bricolage Grotesque"'); } catch { /* font fallback */ }
  const logo = await loadImage("/brand/acadience-mark-white.png");
  const rows = [
    ...data.records.map((record) => ({
      name: record.studentName || "Student",
      id: record.studentNumber || "",
      status: record.status || "present",
      time: record.checkedInAt,
    })),
    ...data.absentees.map((student) => ({
      name: student.fullName || "Student",
      id: student.studentId || "",
      status: "absent",
      time: null,
    })),
  ].sort((a, b) => String(a.name).localeCompare(String(b.name)));

  const rowsPerPage = 22;
  const total = Math.max(1, Math.ceil(rows.length / rowsPerPage));
  const { default: jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  for (let page = 0; page < total; page += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = W * SCALE;
    canvas.height = H * SCALE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not prepare the PDF canvas.");
    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, W, H);
    drawHeader(ctx, data, page + 1, total, logo);
    if (page === 0) {
      drawMeta(ctx, data);
      drawStats(ctx, data);
    }
    drawTableHeader(ctx, page === 0 ? 366 : 168);
    let cursor = (page === 0 ? 366 : 168) + 29;
    rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage).forEach((row, index) => {
      drawRow(ctx, row, cursor, index);
      cursor += 29;
    });
    ctx.strokeStyle = LINE;
    ctx.beginPath();
    ctx.moveTo(40, 1050);
    ctx.lineTo(W - 40, 1050);
    ctx.stroke();
    ctx.fillStyle = MUTED;
    ctx.font = '500 9px "Bricolage Grotesque", sans-serif';
    ctx.fillText("Acadience · Attendance, intelligently verified.", 40, 1075);
    ctx.textAlign = "right";
    ctx.fillText(`Generated ${dateLabel(data.generatedAt || new Date().toISOString())}`, W - 40, 1075);
    ctx.textAlign = "left";
    if (page > 0) pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.94), "JPEG", 0, 0, 595.28, 841.89);
  }
  const filename = `${String(data.course.code || "attendance").replace(/[^A-Za-z0-9_-]+/g, "-")}-attendance.pdf`;
  pdf.save(filename);
}
