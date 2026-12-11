import { one, run } from "./db.js";
import { seedDepartments } from "./departments.js";

// A practical Ghanaian university catalog. Institutions can be extended by a
// platform administrator; the slug is stable and is also the logical shard key.
export const GHANA_UNIVERSITIES = [
  ["University of Ghana", "UG", "university-of-ghana", "ug.edu.gh", "Public university", "Legon, Accra"],
  ["Kwame Nkrumah University of Science and Technology", "KNUST", "knust", "knust.edu.gh", "Public university", "Kumasi"],
  ["University of Cape Coast", "UCC", "university-of-cape-coast", "ucc.edu.gh", "Public university", "Cape Coast"],
  ["University of Education, Winneba", "UEW", "uew", "uew.edu.gh", "Public university", "Winneba"],
  ["University for Development Studies", "UDS", "uds", "uds.edu.gh", "Public university", "Tamale"],
  ["University of Mines and Technology", "UMaT", "umat", "umat.edu.gh", "Public university", "Tarkwa"],
  ["University of Health and Allied Sciences", "UHAS", "uhas", "uhas.edu.gh", "Public university", "Ho"],
  ["University of Energy and Natural Resources", "UENR", "uenr", "uenr.edu.gh", "Public university", "Sunyani"],
  ["University of Environment and Sustainable Development", "UESD", "uesd", "uesd.edu.gh", "Public university", "Somanya"],
  ["University of Professional Studies, Accra", "UPSA", "upsa", "upsa.edu.gh", "Public university", "Accra"],
  ["Ghana Institute of Management and Public Administration", "GIMPA", "gimpa", "gimpa.edu.gh", "Public university", "Accra"],
  ["Ghana Communication Technology University", "GCTU", "gctu", "gctu.edu.gh", "Public university", "Accra"],
  ["Accra Technical University", "ATU", "atu", "atu.edu.gh", "Technical university", "Accra"],
  ["Kumasi Technical University", "KsTU", "kstu", "kstu.edu.gh", "Technical university", "Kumasi"],
  ["Takoradi Technical University", "TTU", "ttu", "ttu.edu.gh", "Technical university", "Takoradi"],
  ["Ho Technical University", "HTU", "htu", "htu.edu.gh", "Technical university", "Ho"],
  ["Koforidua Technical University", "KTU", "ktu", "ktu.edu.gh", "Technical university", "Koforidua"],
  ["Sunyani Technical University", "STU", "stu", "stu.edu.gh", "Technical university", "Sunyani"],
  ["Cape Coast Technical University", "CCTU", "cctu", "cctu.edu.gh", "Technical university", "Cape Coast"],
  ["Tamale Technical University", "TaTU", "tatu", "tatu.edu.gh", "Technical university", "Tamale"],
  ["Bolgatanga Technical University", "BTU", "bolgatu", "bolgatu.edu.gh", "Technical university", "Bolgatanga"],
  ["Ashesi University", "Ashesi", "ashesi", "ashesi.edu.gh", "Private university", "Berekuso"],
  ["Central University", "CU", "central-university", "central.edu.gh", "Private university", "Accra"],
  ["Valley View University", "VVU", "vvu", "vvu.edu.gh", "Private university", "Accra"],
  ["Pentecost University", "PU", "pentecost-university", "pentvars.edu.gh", "Private university", "Accra"],
  ["Presbyterian University, Ghana", "PUG", "presbyterian-university", "presbyuniversity.edu.gh", "Private university", "Abetifi"],
  ["Methodist University Ghana", "MUG", "methodist-university", "mucg.edu.gh", "Private university", "Accra"],
  ["Catholic University of Ghana", "CUG", "catholic-university", "cug.edu.gh", "Private university", "Fiapre"],
  ["Regent University College of Science and Technology", "RUC", "regent-university", "regent.edu.gh", "Private university", "Accra"],
];

export function shardKeyForSlug(slug) {
  return `gh-${String(slug).replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").slice(0, 48) || "institution"}`;
}

export function ensureGhanaUniversities() {
  for (const [name, shortName, slug, domain, type, location] of GHANA_UNIVERSITIES) {
    let university = one("SELECT * FROM universities WHERE slug = ?", slug);
    if (!university) {
      try {
        const inserted = run(
          `INSERT INTO universities (name, short_name, slug, domain, institution_type, location, shard_key, logo_url, student_id_rule, student_id_length, onboarding_completed)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
          name,
          shortName,
          slug,
          domain,
          type,
          location,
          shardKeyForSlug(slug),
          slug === "methodist-university" ? null : `/logos/${slug}.png`,
          slug === "university-of-ghana" || slug === "ug" ? "numeric" : "text",
          slug === "university-of-ghana" || slug === "ug" ? 8 : 20,
        );
        university = one("SELECT * FROM universities WHERE id = ?", Number(inserted.lastInsertRowid));
      } catch {
        university = one("SELECT * FROM universities WHERE domain = ?", domain);
      }
    }
    if (!university) continue;
    if (!university.shard_key) run("UPDATE universities SET shard_key = ? WHERE id = ?", shardKeyForSlug(slug), university.id);
    if (!university.logo_url && slug !== "methodist-university") run("UPDATE universities SET logo_url = ? WHERE id = ?", `/logos/${slug}.png`, university.id);
    if ((slug === "university-of-ghana" || slug === "ug") && (university.student_id_rule !== "numeric" || Number(university.student_id_length) !== 8)) {
      run("UPDATE universities SET student_id_rule = 'numeric', student_id_length = 8 WHERE id = ?", university.id);
    }
    const departmentCount = one("SELECT COUNT(*) AS count FROM departments WHERE university_id = ?", university.id).count;
    if (!Number(departmentCount)) seedDepartments(university.id, run);
  }
}


export function studentIdRule(university) {
  if (university?.student_id_rule === "numeric" && Number(university.student_id_length) > 0) {
    const length = Number(university.student_id_length);
    return {
      pattern: `^\\d{${length}}$`,
      maxLength: length,
      hint: `${length} digits, numbers only`,
    };
  }
  return {
    pattern: "^[A-Za-z0-9-]{3,20}$",
    maxLength: 20,
    hint: "Your institution student ID",
  };
}

export function isValidStudentId(university, studentId) {
  const rule = studentIdRule(university);
  return new RegExp(rule.pattern).test(String(studentId || "").trim());
}
