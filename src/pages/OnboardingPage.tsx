import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { homePathForRole, useAuth } from "../lib/auth";
import { Button, Switch, useToast } from "../components/ui";
import { Logo } from "../components/Brand";
import { Icon } from "../components/Icon";
import { InstitutionPicker } from "../components/InstitutionPicker";
import { DepartmentPicker } from "../components/DepartmentPicker";

interface Department {
  id: number;
  name: string;
  code: string;
}


interface OnboardingStatus {
  completed: boolean;
  role: "student" | "lecturer" | "admin";
  university: {
    id: number;
    name: string;
    shortName: string;
    domain: string;
    type: string | null;
    location: string | null;
    academicYear: string | null;
  };
  departments: Department[];
  universities: { id: number; name: string; shortName: string; domain: string; logoUrl: string | null; shardKey: string | null; studentIdRule?: string | null; studentIdLength?: number | null }[];
  catalog: { name: string; code: string }[];
  profile: {
    fullName: string;
    departmentId: number | null;
    studentId: string | null;
    title: string | null;
    level: string | null;
    phone: string | null;
    phoneVerified: boolean;
    office: string | null;
  };
}

const INSTITUTION_TYPES = [
  "Public university",
  "Private university",
  "Technical university",
  "Polytechnic",
  "College",
  "Institute",
];

export function OnboardingPage() {
  const { user, refreshUser, loading, logout } = useAuth();
  const navigate = useNavigate();
  const { push } = useToast();
  const [status, setStatus] = useState<OnboardingStatus | null>(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [individualMode, setIndividualMode] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [phoneCode, setPhoneCode] = useState("");
  const [phoneStage, setPhoneStage] = useState<"idle" | "sent" | "verified">("idle");
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneNotice, setPhoneNotice] = useState<string | null>(null);

  const [institution, setInstitution] = useState({
    name: "",
    shortName: "",
    domain: "",
    type: "",
    location: "",
    academicYear: "",
  });
  const [departments, setDepartments] = useState<Department[]>([]);
  const [universities, setUniversities] = useState<OnboardingStatus["universities"]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [custom, setCustom] = useState<{ name: string; code: string }[]>([]);
  const [newDepartment, setNewDepartment] = useState({ name: "", code: "" });
  const [profile, setProfile] = useState({
    fullName: "",
    departmentId: "",
    studentId: "",
    level: "",
    title: "Dr.",
    office: "",
    phone: "",
    universityId: "",
  });
  const deptReqRef = useRef(0);
  const actionLockRef = useRef(false);

  useEffect(() => {
    let alive = true;
    api<OnboardingStatus>("/onboarding/status", { retry: false })
      .then((data) => {
        if (!alive) return;
        if (data.completed) {
          navigate(homePathForRole(data.role), { replace: true });
          return;
        }
        setStatus(data);
        setInstitution({
          name: data.university.name,
          shortName: data.university.shortName,
          domain: data.university.domain,
          type: data.university.type || "Public university",
          location: data.university.location || "",
          academicYear: data.university.academicYear || "2026/2027",
        });
        const allUnis = data.universities || [];
        const realUnis =
          data.role === "admin"
            ? allUnis
            : allUnis.filter((u) => u.domain !== "acadience.edu" || allUnis.length <= 1);
        const isPlaceholderUni =
          data.role !== "admin" && data.university.domain === "acadience.edu" && realUnis.length > 0;
        setDepartments(isPlaceholderUni ? [] : data.departments);
        setUniversities(realUnis);
        setSelected(data.role === "admin" ? data.departments.map((department) => department.id) : []);
        setProfile({
          fullName: data.profile.fullName || "",
          departmentId: isPlaceholderUni ? "" : String(data.departments[0]?.id || ""),
          studentId: data.profile.studentId || "",
          level: data.profile.level || "Level 100",
          title: data.profile.title || "Dr.",
          office: data.profile.office || "",
          phone: data.profile.phone || "",
          universityId: isPlaceholderUni ? "" : String(data.university.id),
        });
        setPhoneVerified(Boolean(data.profile.phoneVerified));
        setPhoneStage(data.profile.phoneVerified ? "verified" : "idle");
      })
      .catch((err) => {
        if (alive) setError((err as Error).message);
      });
    return () => {
      alive = false;
    };
  }, [navigate]);

  const isAdmin = status?.role === "admin";
  const steps = useMemo(
    () => (isAdmin ? ["Institution", "Departments", "Finish"] : ["Your profile", "Confirm institution"]),
    [isAdmin],
  );

  if (!loading && !user) return <Navigate to="/login" replace />;
  if (!status) {
    return (
      <div className="onboarding-shell">
        <div className="onboarding-loading">
          {error ? <div className="notice notice--error">{error}</div> : <div className="loader" />}
        </div>
      </div>
    );
  }

  const saveInstitution = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("/onboarding/institution", { method: "PATCH", body: institution });
      setStep(1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveDepartments = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ departments: Department[] }>("/onboarding/departments", {
        method: "PUT",
        body: { departmentIds: selected, newDepartments: custom },
      });
      setDepartments(result.departments);
      setSelected(result.departments.map((department) => department.id));
      setCustom([]);
      setStep(2);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const finishAdmin = async () => {
    if (!phoneVerified) return setError("Verify the administrator phone number before finishing setup.");
    setBusy(true);
    setError(null);
    try {
      await api("/onboarding/complete", { method: "POST" });
      await refreshUser();
      push({ title: "Workspace ready", message: "Your institution is set up.", tone: "success" });
      navigate("/admin", { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sendPhoneCode = async () => {
    setPhoneBusy(true);
    setPhoneNotice(null);
    setError(null);
    try {
      const result = await api<{ phone: string }>("/onboarding/phone/send-otp", {
        method: "POST",
        body: { phone: profile.phone },
      });
      setPhoneStage("sent");
      setPhoneNotice(`Code sent to ${result.phone}. It expires in 10 minutes.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPhoneBusy(false);
    }
  };

  const verifyPhoneCode = async () => {
    if (!/^\d{6}$/.test(phoneCode)) return setError("Enter the code from the SMS.");
    setPhoneBusy(true);
    setPhoneNotice(null);
    setError(null);
    try {
      const result = await api<{ phone: string }>("/onboarding/phone/verify-otp", {
        method: "POST",
        body: { code: phoneCode },
      });
      setPhoneVerified(true);
      setPhoneStage("verified");
      setProfile((current) => ({ ...current, phone: result.phone }));
      setPhoneNotice("Phone verified. You can finish onboarding now.");
      await refreshUser();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPhoneBusy(false);
    }
  };

  const changeInstitution = async (universityId: string) => {
    const reqId = ++deptReqRef.current;
    setProfile((current) => ({ ...current, universityId, departmentId: "" }));
    setDepartments([]);
    setError(null);
    if (!universityId) return;
    try {
      const data = await api<{ departments: Department[] }>(`/public/institutions/${universityId}/departments`, { retry: false });
      if (deptReqRef.current !== reqId) return;
      setDepartments(data.departments);
      setProfile((current) =>
        current.universityId === universityId
          ? { ...current, departmentId: String(data.departments[0]?.id || "") }
          : current,
      );
    } catch (err) {
      if (deptReqRef.current !== reqId) return;
      setError((err as Error).message);
    }
  };

  const saveProfile = async () => {
    if (actionLockRef.current) return;
    if (!individualMode && !profile.universityId) {
      setError("Search and select your institution first.");
      return;
    }
    actionLockRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await api("/onboarding/profile", {
        method: "PUT",
        body: {
          fullName: profile.fullName,
          individual: individualMode,
          universityId: Number(profile.universityId) || undefined,
          departmentId: Number(profile.departmentId),
          studentId: profile.studentId,
          level: profile.level,
          title: profile.title,
          office: profile.office,
          phone: profile.phone,
        },
      });
      await refreshUser();
      push({ title: "Profile complete", message: "Your institution profile is ready.", tone: "success" });
      navigate(homePathForRole(status.role), { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const addCustomDepartment = () => {
    const name = newDepartment.name.trim();
    const code = newDepartment.code.trim().toUpperCase();
    if (name.length < 2 || code.length < 2) {
      setError("Enter a department name and a 2–5 letter code.");
      return;
    }
    if (departments.some((department) => department.code === code)) {
      setError("A department with that code already exists.");
      return;
    }
    setCustom((current) => [...current, { name, code }]);
    setNewDepartment({ name: "", code: "" });
    setError(null);
  };

  const selectedUniversity = universities.find((university) => String(university.id) === profile.universityId);
  const studentIdNumeric = selectedUniversity?.studentIdRule === "numeric";
  const studentIdLength = Number(selectedUniversity?.studentIdLength || 8);
  const departmentName = departments.find((department) => String(department.id) === profile.departmentId)?.name;

  return (
    <div className="onboarding-shell">
      <aside className="onboarding-side">
        <Logo variant="light" size={32} showTagline />
        <div className="onboarding-side__intro">
          <div className="eyebrow" style={{ color: "rgba(255,255,255,.55)" }}>Welcome to Acadience</div>
          <h1>{isAdmin ? "Set up your institution." : "Complete your profile."}</h1>
          <p>
            {isAdmin
              ? "These details shape the workspace every student and lecturer will use."
              : "Confirm who you are and which academic department you belong to."}
          </p>
        </div>
        <div className="onboarding-steps">
          {steps.map((label, index) => (
            <div key={label} className={`onboarding-step ${index === step ? "is-current" : ""} ${index < step ? "is-done" : ""}`}>
              <span>{index < step ? "✓" : index + 1}</span>
              <b>{label}</b>
            </div>
          ))}
        </div>
        <div className="onboarding-side__foot">
          Acadience · {status.role}
        </div>
      </aside>

      <main className="onboarding-main">
        <div className="onboarding-card">
          {error && <div className="notice notice--error">{error}</div>}

          {isAdmin && step === 0 && (
            <>
              <div className="onboarding-head">
                <div className="eyebrow">Step 1 of 3</div>
                <h2>Institution information</h2>
                <p>Use the official details students and lecturers will recognise.</p>
              </div>
              <div className="form-grid">
                <div className="field span-2">
                  <label htmlFor="ob-name">Institution name</label>
                  <input id="ob-name" className="input" value={institution.name} onChange={(event) => setInstitution((current) => ({ ...current, name: event.target.value }))} />
                </div>
                <div className="field">
                  <label htmlFor="ob-short">Short name</label>
                  <input id="ob-short" className="input" maxLength={12} value={institution.shortName} onChange={(event) => setInstitution((current) => ({ ...current, shortName: event.target.value.toUpperCase() }))} />
                </div>
                <div className="field">
                  <label htmlFor="ob-domain">Email domain</label>
                  <input id="ob-domain" className="input" placeholder="university.edu" value={institution.domain} onChange={(event) => setInstitution((current) => ({ ...current, domain: event.target.value }))} />
                </div>
                <div className="field">
                  <label htmlFor="ob-type">Institution type</label>
                  <select id="ob-type" className="select" value={institution.type} onChange={(event) => setInstitution((current) => ({ ...current, type: event.target.value }))}>
                    {INSTITUTION_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="ob-year">Academic year</label>
                  <input id="ob-year" className="input" placeholder="2026/2027" value={institution.academicYear} onChange={(event) => setInstitution((current) => ({ ...current, academicYear: event.target.value }))} />
                </div>
                <div className="field span-2">
                  <label htmlFor="ob-location">Location</label>
                  <input id="ob-location" className="input" placeholder="City, country" value={institution.location} onChange={(event) => setInstitution((current) => ({ ...current, location: event.target.value }))} />
                </div>
              </div>
              <div className="onboarding-actions">
                <Button variant="primary" loading={busy} onClick={saveInstitution}>Continue to departments</Button>
              </div>
            </>
          )}

          {isAdmin && step === 1 && (
            <>
              <div className="onboarding-head">
                <div className="eyebrow">Step 2 of 3</div>
                <h2>Academic departments</h2>
                <p>Choose the departments in use. Unselected empty departments are removed.</p>
              </div>
              <div className="onboarding-departments">
                {departments.map((department) => (
                  <label key={department.id} className={`onboarding-department ${selected.includes(department.id) ? "is-selected" : ""}`}>
                    <input
                      type="checkbox"
                      checked={selected.includes(department.id)}
                      onChange={(event) =>
                        setSelected((current) =>
                          event.target.checked ? [...current, department.id] : current.filter((id) => id !== department.id),
                        )
                      }
                    />
                    <span className="onboarding-department__code">{department.code}</span>
                    <span>{department.name}</span>
                  </label>
                ))}
                {custom.map((department) => (
                  <div key={department.code} className="onboarding-department is-selected">
                    <span className="onboarding-department__code">{department.code}</span>
                    <span>{department.name}</span>
                    <em>New</em>
                  </div>
                ))}
              </div>
              <div className="onboarding-add">
                <input className="input" placeholder="Department name" value={newDepartment.name} onChange={(event) => setNewDepartment((current) => ({ ...current, name: event.target.value }))} />
                <input className="input" placeholder="Code" maxLength={5} value={newDepartment.code} onChange={(event) => setNewDepartment((current) => ({ ...current, code: event.target.value.toUpperCase() }))} />
                <Button onClick={addCustomDepartment} icon="Plus">Add</Button>
              </div>
              <div className="onboarding-actions">
                <Button onClick={() => setStep(0)}>Back</Button>
                <Button variant="primary" loading={busy} onClick={saveDepartments}>Continue to review</Button>
              </div>
            </>
          )}

          {isAdmin && step === 2 && (
            <>
              <div className="onboarding-head">
                <div className="eyebrow">Step 3 of 3</div>
                <h2>Ready to open the workspace</h2>
                <p>Review the essentials before students and lecturers join.</p>
              </div>
              <div className="onboarding-summary">
                <div><span>Institution</span><b>{individualMode ? "Independent lecturer workspace" : institution.name}</b></div>
                <div><span>Email domain</span><b>@{institution.domain}</b></div>
                <div><span>Type</span><b>{institution.type || "Not set"}</b></div>
                <div><span>Academic year</span><b>{institution.academicYear || "Not set"}</b></div>
                <div><span>Departments</span><b>{departments.length}</b></div>
                <div><span>Administrator</span><b>{user?.fullName}</b></div>
              </div>
              <div className="notice">
                <Icon name="Geofence" size={15} />
                <span>Default attendance policy: 250 m geofence, 10-minute code rotation, 75% attendance threshold. You can change these later.</span>
              </div>
              <div className="field span-2">
                <label htmlFor="ob-admin-phone">Administrator phone number</label>
                <input
                  id="ob-admin-phone"
                  className="input"
                  inputMode="tel"
                  placeholder="0209253226"
                  value={profile.phone}
                  onChange={(event) => {
                    setProfile((current) => ({ ...current, phone: event.target.value }));
                    setPhoneVerified(false);
                    setPhoneStage("idle");
                    setPhoneCode("");
                    setPhoneNotice(null);
                  }}
                />
                <small className="field__hint">Used for SMS sign-in codes and account recovery.</small>
              </div>
              <div className="phone-verify span-2">
                <div className="phone-verify__head">
                  <div>
                    <b>{phoneVerified ? "Administrator phone verified" : "Verify the administrator phone"}</b>
                    <small>{phoneVerified ? "This number can receive sign-in and recovery codes." : "We’ll text a 6-digit code to this number."}</small>
                  </div>
                  <span className={`badge ${phoneVerified ? "badge--verified" : "badge--neutral"}`}>{phoneVerified ? "Verified" : "Not verified"}</span>
                </div>
                {!phoneVerified && (
                  <div className="phone-verify__actions">
                    <Button size="small" loading={phoneBusy} disabled={!profile.phone.trim()} onClick={sendPhoneCode}>Send code</Button>
                    {phoneStage === "sent" && (
                      <>
                        <input className="input phone-verify__code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit code" value={phoneCode} onChange={(event) => setPhoneCode(event.target.value.replace(/\D/g, "").slice(0, 6))} />
                        <Button size="small" variant="primary" loading={phoneBusy} onClick={verifyPhoneCode}>Verify</Button>
                      </>
                    )}
                  </div>
                )}
                {phoneNotice && <div className="phone-verify__notice">{phoneNotice}</div>}
              </div>
              <div className="onboarding-actions">
                <Button onClick={() => setStep(1)}>Back</Button>
                <Button variant="primary" loading={busy} onClick={finishAdmin}>Finish setup</Button>
              </div>
            </>
          )}

          {!isAdmin && step === 0 && (
            <>
              <div className="onboarding-head">
                <div className="eyebrow">Step 1 of 2</div>
                <h2>Your profile</h2>
                <p>{individualMode ? "Set up an independent lecturer workspace. You can still be added to an institution later." : "Choose your institution first, then the department you belong to."}</p>
              </div>
              <div className="form-grid">
                <div className="field span-2">
                  <label htmlFor="ob-fullname">Full name</label>
                  <input id="ob-fullname" className="input" value={profile.fullName} onChange={(event) => setProfile((current) => ({ ...current, fullName: event.target.value }))} />
                </div>
                {status.role === "lecturer" && (
                  <div className="toggle-row span-2">
                    <div><b>Independent lecturer workspace</b><p>Use this if you are not joining an institution yet. You can still create classes and take attendance.</p></div>
                    <Switch checked={individualMode} onChange={setIndividualMode} label="Independent lecturer workspace" />
                  </div>
                )}
                {!individualMode && (
                  <div className="field">
                    <label htmlFor="ob-university">Institution</label>
                    <InstitutionPicker
                      id="ob-university"
                      institutions={universities}
                      value={profile.universityId}
                      onChange={changeInstitution}
                      required
                    />
                  </div>
                )}
                {!individualMode && (
                  <div className="field">
                    <label htmlFor="ob-dept">Department</label>
                    <DepartmentPicker
                      id="ob-dept"
                      departments={departments}
                      value={profile.departmentId}
                      onChange={(departmentId) => setProfile((current) => ({ ...current, departmentId }))}
                      disabled={!profile.universityId}
                      required
                    />
                  </div>
                )}
                <div className="field">
                  <label htmlFor="ob-phone">Phone number</label>
                  <input
                    id="ob-phone"
                    className="input"
                    inputMode="tel"
                    placeholder="0551307929"
                    value={profile.phone}
                    onChange={(event) => {
                      setProfile((current) => ({ ...current, phone: event.target.value }));
                      setPhoneVerified(false);
                      setPhoneStage("idle");
                      setPhoneCode("");
                      setPhoneNotice(null);
                    }}
                  />
                  <small className="field__hint">We send a one-time verification code by SMS.</small>
                </div>
                <div className="phone-verify span-2">
                  <div className="phone-verify__head">
                    <div>
                      <b>{phoneVerified ? "Phone verified" : "Verify your phone"}</b>
                      <small>{phoneVerified ? "This number is ready for SMS notifications and account recovery." : "We’ll text a 6-digit code to this number."}</small>
                    </div>
                    <span className={`badge ${phoneVerified ? "badge--verified" : "badge--neutral"}`}>{phoneVerified ? "Verified" : "Not verified"}</span>
                  </div>
                  {!phoneVerified && (
                    <div className="phone-verify__actions">
                      <Button size="small" loading={phoneBusy} disabled={!profile.phone.trim()} onClick={sendPhoneCode}>Send code</Button>
                      {phoneStage === "sent" && (
                        <>
                          <input
                            className="input phone-verify__code"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            placeholder="6-digit code"
                            value={phoneCode}
                            onChange={(event) => setPhoneCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                          />
                          <Button size="small" variant="primary" loading={phoneBusy} onClick={verifyPhoneCode}>Verify</Button>
                        </>
                      )}
                    </div>
                  )}
                  {phoneNotice && <div className="phone-verify__notice">{phoneNotice}</div>}
                </div>
                {status.role === "student" ? (
                  <>
                    <div className="field">
                      <label htmlFor="ob-student-id">Student ID</label>
                      <input
                        id="ob-student-id"
                        className="input"
                        value={profile.studentId}
                        onChange={(event) => setProfile((current) => ({ ...current, studentId: studentIdNumeric ? event.target.value.replace(/\D/g, "").slice(0, studentIdLength) : event.target.value }))}
                        inputMode={studentIdNumeric ? "numeric" : "text"}
                        maxLength={studentIdNumeric ? studentIdLength : 20}
                      />
                      {studentIdNumeric && <small className="field__hint">{studentIdLength} digits, numbers only.</small>}
                    </div>
                    <div className="field">
                      <label htmlFor="ob-level">Level</label>
                      <select id="ob-level" className="select" value={profile.level} onChange={(event) => setProfile((current) => ({ ...current, level: event.target.value }))}>
                        {["Level 100", "Level 200", "Level 300", "Level 400", "Level 500", "Postgraduate"].map((level) => <option key={level} value={level}>{level}</option>)}
                      </select>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="field">
                      <label htmlFor="ob-title">Title</label>
                      <select id="ob-title" className="select" value={profile.title} onChange={(event) => setProfile((current) => ({ ...current, title: event.target.value }))}>
                        {["Dr.", "Prof.", "Mr.", "Mrs.", "Ms.", "Ing."].map((title) => <option key={title} value={title}>{title}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="ob-office">Office</label>
                      <input id="ob-office" className="input" placeholder="e.g. CS Building, Room 204" value={profile.office} onChange={(event) => setProfile((current) => ({ ...current, office: event.target.value }))} />
                    </div>
                  </>
                )}
              </div>
              <div className="onboarding-actions">
                <Button
                  variant="primary"
                  onClick={() => {
                    if (profile.fullName.trim().length < 3) return setError("Enter your full name.");
                    if (!individualMode && !profile.departmentId) return setError("Choose your department.");
                    if (status.role === "student" && !profile.studentId.trim()) return setError("Enter your student ID.");
                    if (!profile.phone.trim()) return setError("Enter your phone number.");
                    if (!phoneVerified) return setError("Verify your phone number before continuing.");
                    setError(null);
                    setStep(1);
                  }}
                >
                  Review institution
                </Button>
              </div>
            </>
          )}

          {!isAdmin && step === 1 && (
            <>
              <div className="onboarding-head">
                <div className="eyebrow">Step 2 of 2</div>
                <h2>Confirm your profile</h2>
                <p>Check that these details are correct before finishing.</p>
              </div>
              <div className="onboarding-summary">
                <div><span>Department</span><b>{departmentName || "Not selected"}</b></div>
                <div><span>Role</span><b>{status.role === "student" ? "Student" : "Lecturer"}</b></div>
                <div><span>Name</span><b>{profile.fullName}</b></div>
                <div><span>Contact</span><b>{profile.phone || "Not provided"}</b></div>
              </div>
              <div className="onboarding-actions">
                <Button onClick={() => setStep(0)}>Back</Button>
                <Button variant="primary" loading={busy} onClick={saveProfile}>Finish onboarding</Button>
              </div>
            </>
          )}
        </div>
        <div className="onboarding-foot">
          Signed in as {user?.email} · <button type="button" onClick={() => logout()}>Sign out</button>
        </div>
      </main>
    </div>
  );
}
