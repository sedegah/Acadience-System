import crypto from "node:crypto";
import { all, one, run, audit, transaction } from "./db.js";
import { hashPassword } from "./auth.js";

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const ID_RE = /\b(?=[A-Z0-9][A-Z0-9/-]{4,19}\b)(?=[A-Z0-9/-]*\d)[A-Z0-9][A-Z0-9/-]{4,19}\b/g;
const HEADER_WORDS = new Set([
  "student", "students", "name", "full", "id", "email", "e-mail", "number", "no", "index",
  "matric", "matriculation", "registration", "course", "class", "list", "roster", "level",
  "department", "phone", "contact", "status",
]);

function clean(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function normalize(value) {
  return clean(value).toLowerCase().replace(/[^a-z0-9@._%+-]/g, "");
}

function possibleName(value) {
  const text = clean(value).replace(/["'|,;]+/g, " ");
  if (!text) return "";
  const lower = text.toLowerCase();
  if (HEADER_WORDS.has(lower)) return "";
  if (/^(student\s*name|full\s*name|name|email|student\s*id|index\s*number)/i.test(text)) return "";
  const words = text.split(/\s+/).filter((word) => !HEADER_WORDS.has(word.toLowerCase()));
  const name = words.join(" ").trim();
  if (name.length < 2 || name.length > 100) return "";
  return name;
}

function nameFromEmail(email) {
  return String(email || "")
    .split("@")[0]
    .replace(/[._-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .trim();
}

function parseLine(line) {
  const text = clean(line);
  if (!text) return null;
  const emails = text.match(EMAIL_RE) || [];
  const ids = (text.match(ID_RE) || []).filter((value) => {
    if (/^\d{1,4}$/.test(value)) return false;
    if (/^(19|20)\d{2}$/.test(value)) return false;
    return true;
  });
  if (!emails.length && !ids.length) return null;
  let remainder = text.replace(EMAIL_RE, " ");
  for (const id of ids) remainder = remainder.replace(id, " ");
  remainder = remainder.replace(/[|,;\t]+/g, " ");
  const name = possibleName(remainder);
  return {
    name: name || nameFromEmail(emails[0]) || (ids[0] ? `Student ${ids[0]}` : ""),
    email: emails[0] || null,
    studentId: ids[0] || null,
  };
}

function recordsFromRows(rows) {
  if (!Array.isArray(rows) || !rows.length) return [];
  const headerIndex = rows.slice(0, 8).findIndex((row) => {
    const cells = (row || []).map((cell) => normalize(cell));
    return cells.some((cell) => ["name", "fullname", "studentname"].includes(cell)) ||
      cells.some((cell) => ["email", "studentemail", "universityemail"].includes(cell)) ||
      cells.some((cell) => ["id", "studentid", "studentnumber", "indexnumber", "matricnumber"].includes(cell));
  });
  if (headerIndex === -1) {
    return rows.flatMap((row) => {
      const record = parseLine((row || []).map(clean).join(" "));
      return record ? [record] : [];
    });
  }
  const headers = (rows[headerIndex] || []).map((cell) => normalize(cell));
  const find = (...names) => headers.findIndex((header) => names.includes(header));
  const nameIdx = find("name", "fullname", "studentname", "names");
  const emailIdx = find("email", "studentemail", "universityemail", "emailaddress");
  const idIdx = find("id", "studentid", "studentnumber", "indexnumber", "matricnumber", "registrationnumber", "studentno", "index");
  const records = [];
  for (const row of rows.slice(headerIndex + 1)) {
    if (!row) continue;
    const name = clean(row[nameIdx]);
    const email = clean(row[emailIdx]);
    const studentId = clean(row[idIdx]);
    if (!name && !email && !studentId) continue;
    if (!email && !studentId) continue;
    records.push({
      name: name || nameFromEmail(email) || `Student ${studentId}`,
      email: email || null,
      studentId: studentId || null,
    });
  }
  return records;
}

function recordsFromText(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map(parseLine)
    .filter(Boolean);
}

function dedupe(records) {
  const map = new Map();
  for (const record of records) {
    const email = clean(record.email).toLowerCase();
    const studentId = clean(record.studentId).toUpperCase();
    if (!email && !studentId) continue;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
    const key = email ? `e:${email}` : `i:${studentId}`;
    const existing = map.get(key);
    if (existing) {
      if (!existing.name && record.name) existing.name = record.name;
      if (!existing.email && email) existing.email = email;
      if (!existing.studentId && studentId) existing.studentId = studentId;
    } else {
      map.set(key, {
        name: clean(record.name),
        email: email || null,
        studentId: studentId || null,
      });
    }
  }
  return [...map.values()];
}

export async function parseRosterFile({ buffer, filename }) {
  const ext = String(filename || "").toLowerCase().split(".").pop();
  if (ext === "xlsx" || ext === "xls") {
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
    const records = [];
    for (const sheetName of workbook.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
        header: 1,
        blankrows: false,
        raw: false,
        defval: "",
      });
      records.push(...recordsFromRows(rows));
    }
    return dedupe(records);
  }
  if (ext === "docx" || ext === "doc") {
    if (ext === "doc") {
      throw new Error("Legacy .doc files are not supported. Save the document as .docx and try again.");
    }
    const mammoth = await import("mammoth");
    const html = (await mammoth.default.convertToHtml({ buffer })).value;
    const tableRows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((match) => {
      return [...match[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) =>
        cell[1]
          .replace(/<[^>]+>/g, " ")
          .replace(/&nbsp;/gi, " ")
          .replace(/&amp;/gi, "&")
          .replace(/&lt;/gi, "<")
          .replace(/&gt;/gi, ">")
          .replace(/&#39;|&apos;/gi, "'")
          .replace(/&quot;/gi, '"')
          .replace(/\s+/g, " ")
          .trim(),
      );
    });
    if (tableRows.length) {
      const records = recordsFromRows(tableRows);
      if (records.length) return dedupe(records);
    }
    const result = await mammoth.default.extractRawText({ buffer });
    return dedupe(recordsFromText(result.value));
  }
  if (ext === "pdf") {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      return dedupe(recordsFromText(result.text));
    } finally {
      await parser.destroy();
    }
  }
  if (ext === "csv" || ext === "txt") {
    const text = buffer.toString("utf8");
    const rows = text.split(/\r?\n/).filter(Boolean).map((line) => line.split(",").map((cell) => cell.replace(/^"|"$/g, "")));
    return dedupe([...recordsFromRows(rows), ...recordsFromText(text)]);
  }
  throw new Error("Upload a PDF, Word (.docx), Excel (.xlsx/.xls) or CSV file.");
}

function uniquePlaceholderEmail(studentId, university) {
  const local = String(studentId || crypto.randomBytes(3).toString("hex"))
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, "")
    .slice(0, 40) || "student";
  let email = `${local}@import.${university.domain}`;
  let attempt = 1;
  while (one("SELECT id FROM users WHERE email = ? COLLATE NOCASE", email)) {
    email = `${local}${attempt}@import.${university.domain}`;
    attempt += 1;
  }
  return email;
}

export function importRoster({ course, university, records, actor, ip }) {
  const imported = [];
  const skipped = [];
  const seen = new Set();
  for (const record of records.slice(0, 500)) {
    const name = clean(record.name);
    const email = clean(record.email).toLowerCase() || null;
    const studentId = clean(record.studentId) || null;
    if (!email && !studentId) {
      skipped.push({ ...record, reason: "Need a student ID or email" });
      continue;
    }
    const dedupeKey = email ? `e:${email}` : `i:${studentId.toLowerCase()}`;
    if (seen.has(dedupeKey)) {
      skipped.push({ ...record, reason: "Duplicate in upload" });
      continue;
    }
    seen.add(dedupeKey);
    let student = null;
    if (studentId) {
      student = one(
        "SELECT * FROM users WHERE university_id = ? AND role = 'student' AND student_id = ? COLLATE NOCASE",
        university.id,
        studentId,
      );
    }
    if (!student && email) {
      const byEmail = one(
        "SELECT * FROM users WHERE email = ? COLLATE NOCASE",
        email,
      );
      if (byEmail) {
        if (byEmail.role !== "student" || byEmail.university_id !== university.id) {
          skipped.push({ ...record, reason: "Email belongs to another account" });
          continue;
        }
        student = byEmail;
      }
    }
    let createdAccount = false;
    if (!student) {
      const finalEmail = email || uniquePlaceholderEmail(studentId, university);
      const finalName = name || nameFromEmail(finalEmail) || `Student ${studentId || ""}`.trim();
      const randomPassword = hashPassword(crypto.randomBytes(24).toString("base64url"));
      const insert = run(
        `INSERT INTO users (university_id, department_id, role, email, password_hash, full_name, student_id, verified, active)
         VALUES (?, ?, 'student', ?, ?, ?, ?, 0, 1)`,
        university.id,
        course.department_id || null,
        finalEmail,
        randomPassword,
        finalName,
        studentId,
      );
      student = one("SELECT * FROM users WHERE id = ?", Number(insert.lastInsertRowid));
      createdAccount = true;
    }
    const existingEnrollment = one(
      "SELECT id FROM enrollments WHERE course_id = ? AND student_id = ?",
      course.id,
      student.id,
    );
    if (existingEnrollment) {
      skipped.push({
        name: student.full_name,
        email: student.email,
        studentId: student.student_id,
        reason: "Already enrolled",
      });
      continue;
    }
    run("INSERT INTO enrollments (course_id, student_id) VALUES (?, ?)", course.id, student.id);
    imported.push({
      id: student.id,
      name: student.full_name,
      email: student.email,
      studentId: student.student_id,
      createdAccount,
    });
  }
  const createdAccounts = imported.filter((student) => student.createdAccount).length;
  audit({
    universityId: university.id,
    actorId: actor.id,
    actorName: actor.full_name,
    action: "enrollment.document_imported",
    entityType: "course",
    entityId: course.id,
    details: {
      course: course.code,
      imported: imported.length,
      skipped: skipped.length,
      createdAccounts,
      source: "pdf/docx/xlsx/csv",
    },
    ip,
  });
  return {
    imported,
    skipped: skipped.slice(0, 100),
    importedCount: imported.length,
    skippedCount: skipped.length,
    createdAccounts,
  };
}

/**
 * Finds unverified placeholder student accounts created by lecturer roster imports
 * that match the student's ID or email at this institution.
 */
export function findPreImportedPlaceholders({ universityId, studentId, email, excludeUserId = null }) {
  const cleanId = clean(studentId);
  const cleanEmail = clean(email).toLowerCase();
  if (!cleanId && !cleanEmail) return [];

  const clauses = [];
  const params = [universityId];
  if (cleanId) {
    clauses.push("student_id = ? COLLATE NOCASE");
    params.push(cleanId);
  }
  if (cleanEmail) {
    clauses.push("email = ? COLLATE NOCASE");
    params.push(cleanEmail);
  }

  let sql = `SELECT * FROM users
              WHERE university_id = ?
                AND role = 'student'
                AND verified = 0
                AND phone_verified = 0
                AND (${clauses.join(" OR ")})`;
  if (excludeUserId) {
    sql += " AND id <> ?";
    params.push(excludeUserId);
  }
  sql += " ORDER BY id ASC";
  return all(sql, ...params);
}

/**
 * Merges enrollments and any attendance records from pre-imported placeholder student rows
 * into the real student's account, then removes the placeholder rows.
 * Returns the list of course codes the student is now enrolled in from those placeholders.
 */
export function mergePreImportedEnrollments({ universityId, userId, studentId, email }) {
  const placeholders = findPreImportedPlaceholders({
    universityId,
    studentId,
    email,
    excludeUserId: userId,
  });
  if (!placeholders.length) return [];

  const enrolledCodes = new Set();
  transaction(() => {
    for (const placeholder of placeholders) {
      const courses = all(
        `SELECT e.course_id, c.code
           FROM enrollments e
           JOIN courses c ON c.id = e.course_id
          WHERE e.student_id = ? AND c.university_id = ?`,
        placeholder.id,
        universityId,
      );
      for (const row of courses) {
        const exists = one(
          "SELECT id FROM enrollments WHERE course_id = ? AND student_id = ?",
          row.course_id,
          userId,
        );
        if (!exists) {
          run("INSERT INTO enrollments (course_id, student_id) VALUES (?, ?)", row.course_id, userId);
        }
        enrolledCodes.add(row.code);
      }
      run("UPDATE attendance_records SET student_id = ? WHERE student_id = ?", userId, placeholder.id);
      run("DELETE FROM enrollments WHERE student_id = ?", placeholder.id);
      run("DELETE FROM users WHERE id = ?", placeholder.id);
    }
  });
  return [...enrolledCodes];
}

/**
 * Claims an existing pre-imported placeholder student account on registration (or inserts a new user
 * if none exists), merging any additional matching placeholder rows so the student is automatically
 * enrolled in every class whose roster included their student ID or email.
 */
export function claimOrCreateStudentAccount(payload) {
  return transaction(() => {
    const placeholders = findPreImportedPlaceholders({
      universityId: payload.universityId,
      studentId: payload.studentId,
      email: payload.email,
    });

    let userId;
    if (placeholders.length > 0) {
      const primary = placeholders[0];
      userId = primary.id;
      run(
        `UPDATE users
            SET university_id = ?,
                shard_key = ?,
                department_id = COALESCE(?, department_id),
                email = ?,
                password_hash = ?,
                full_name = ?,
                student_id = ?,
                phone = ?,
                phone_verified = 1,
                verified = 1,
                active = 1
          WHERE id = ?`,
        payload.universityId,
        payload.shardKey,
        payload.departmentId,
        payload.email,
        payload.passwordHash,
        payload.fullName,
        payload.studentId,
        payload.phone,
        userId,
      );

      // Merge any extra placeholder rows (strictly scoped to the same institution)
      for (const extra of placeholders.slice(1)) {
        const courses = all(
          `SELECT e.course_id
             FROM enrollments e
             JOIN courses c ON c.id = e.course_id
            WHERE e.student_id = ? AND c.university_id = ?`,
          extra.id,
          payload.universityId,
        );
        for (const row of courses) {
          const exists = one(
            "SELECT id FROM enrollments WHERE course_id = ? AND student_id = ?",
            row.course_id,
            userId,
          );
          if (!exists) {
            run("INSERT INTO enrollments (course_id, student_id) VALUES (?, ?)", row.course_id, userId);
          }
        }
        run(
          "UPDATE attendance_records SET student_id = ? WHERE student_id = ? AND university_id = ?",
          userId,
          extra.id,
          payload.universityId,
        );
        run("DELETE FROM enrollments WHERE student_id = ?", extra.id);
        run("DELETE FROM users WHERE id = ? AND university_id = ?", extra.id, payload.universityId);
      }
    } else {
      const inserted = run(
        `INSERT INTO users (university_id, shard_key, department_id, role, email, password_hash, full_name, student_id, staff_id, phone, phone_verified, verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`,
        payload.universityId,
        payload.shardKey,
        payload.departmentId,
        payload.role,
        payload.email,
        payload.passwordHash,
        payload.fullName,
        payload.studentId,
        payload.staffId,
        payload.phone,
      );
      userId = Number(inserted.lastInsertRowid);
    }

    const autoEnrolledCourses = all(
      `SELECT c.code FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE e.student_id = ? AND c.university_id = ? ORDER BY c.code`,
      userId,
      payload.universityId,
    ).map((r) => r.code);

    return { userId, claimed: placeholders.length > 0, autoEnrolledCourses };
  });
}
