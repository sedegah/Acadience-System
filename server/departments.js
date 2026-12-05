export const DEPARTMENT_CATALOG = [
  ["Computer Science", "CS"],
  ["Information Technology", "IT"],
  ["Software Engineering", "SE"],
  ["Cybersecurity", "CY"],
  ["Data Science and Artificial Intelligence", "DSAI"],
  ["Electrical and Electronic Engineering", "EEE"],
  ["Mechanical Engineering", "ME"],
  ["Civil Engineering", "CE"],
  ["Architecture", "ARC"],
  ["Mathematics", "MTH"],
  ["Statistics", "STA"],
  ["Physics", "PHY"],
  ["Chemistry", "CHM"],
  ["Biology", "BIO"],
  ["Biochemistry", "BCH"],
  ["Microbiology", "MCB"],
  ["Medicine and Surgery", "MED"],
  ["Nursing", "NUR"],
  ["Pharmacy", "PHA"],
  ["Public Health", "PUH"],
  ["Business Administration", "BUA"],
  ["Accounting", "ACC"],
  ["Finance", "FIN"],
  ["Economics", "ECO"],
  ["Law", "LAW"],
  ["English", "ENG"],
  ["Education", "EDU"],
  ["Psychology", "PSY"],
  ["Sociology", "SOC"],
  ["Political Science", "POL"],
  ["Mass Communication", "MCM"],
  ["Agriculture", "AGR"],
  ["Environmental Science", "ENV"],
];

export function seedDepartments(universityId, run) {
  for (const [name, code] of DEPARTMENT_CATALOG) {
    run(
      "INSERT OR IGNORE INTO departments (university_id, name, code) VALUES (?, ?, ?)",
      universityId,
      name,
      code,
    );
  }
}
