import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import "../PrivacyNotice.css";
import { ArrowLeft, ArrowRight, BadgeCheck, Check, IdCard, Mail, ShieldCheck, ShoppingBag, Store, User, X } from "lucide-react";
import AuthLayout from "../../components/layout/AuthLayout.jsx";
import OtpInput, { DevCodeHint, ResendCode } from "../../components/auth/OtpInput.jsx";
import PasswordField, { PasswordStrength, passwordMeetsRules } from "../../components/auth/PasswordField.jsx";
import RecoveryQuestions, { emptyRecoveryQuestions, recoveryQuestionsComplete } from "../../components/auth/RecoveryQuestions.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { authService } from "../../services/api";
import { BUYER_DOMAINS, CAMPUS_DOMAIN } from "../../config/email.js";
import { cleanName, joinName, namePartError, typeName } from "../../utils/personName.js";

const ROLE_CARDS = [
  { value: "buyer", title: "I want to buy", text: "Food, merch and student-made goods", icon: ShoppingBag },
  { value: "seller", title: "I want to sell", text: "Open a stall and take orders", icon: Store },
];
// Three short steps so each one fits on a single screen.
const STEPS = ["Account", "Security", "CSUCC ID"];
// Buyers with a personal email (e.g. Gmail) have no CSUCC ID: they finish after Security and get an automatic buyer ID.
const PUBLIC_STEPS = STEPS.slice(0, 2);
// Email confirmation: idle → sent (code boxes open) → verified (token in hand).
const NO_OTP = { status: "idle", code: "", error: "", busy: false, resendAt: 0, devCode: "", token: "" };
// VITE_SKIP_EMAIL_OTP=true hides the email code while testing on the dev server (the API needs SKIP_EMAIL_OTP=true too).
const SKIP_OTP = import.meta.env.DEV && import.meta.env.VITE_SKIP_EMAIL_OTP === "true";
const apiError = (err, fallback) => err.response?.data?.details?.map((detail) => detail.message).join(" ") || err.response?.data?.error || fallback;

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    first_name: "", middle_name: "", last_name: "", emailUser: "", emailDomain: CAMPUS_DOMAIN, emailTyped: null, password: "", confirmPassword: "", security_questions: emptyRecoveryQuestions(1), privacy: false,
    role: "buyer", campus_id: "", affiliation: "student", department: "", store_name: "", campus_location: "",
  });
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [otp, setOtp] = useState(NO_OTP);
  const emailRef = useRef(null);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const NAME_LABELS = { first_name: "first name", last_name: "last name" };
  // Name boxes: letters only, each word capitalised as it's typed ("dela cruz" → "Dela Cruz").
  const setName = (key) => (e) => {
    const value = typeName(e.target.value);
    setForm({ ...form, [key]: value });
    if (fieldErrors[key] && !namePartError(value, NAME_LABELS[key])) setFieldErrors((current) => ({ ...current, [key]: undefined }));
  };
  const tidyName = (key) => () => {
    setForm((current) => ({ ...current, [key]: cleanName(current[key]) }));
    // First and last name are checked as soon as the box is left (middle name is optional).
    if (NAME_LABELS[key]) setFieldErrors((current) => ({ ...current, [key]: namePartError(form[key], NAME_LABELS[key]) || undefined }));
  };
  // Buyers may use a campus or personal (Gmail) address; sellers must use their campus email.
  const domains = form.role === "seller" ? [CAMPUS_DOMAIN] : BUYER_DOMAINS;
  const email = `${form.emailUser.trim().toLowerCase()}@${form.emailDomain}`;
  const emailVerified = otp.status === "verified";
  const isPublic = form.role === "buyer" && form.emailDomain !== CAMPUS_DOMAIN;
  const steps = isPublic ? PUBLIC_STEPS : STEPS;

  // People often type or paste the full address. A typed "@domain" stays in the box until it
  // matches an allowed domain, which then moves into the domain picker / suffix.
  const emailBox = form.emailTyped == null ? form.emailUser : `${form.emailUser}@${form.emailTyped}`;
  const handleEmailChange = (e) => {
    const raw = e.target.value.replace(/\s/g, "");
    const at = raw.indexOf("@");
    const user = at === -1 ? raw : raw.slice(0, at);
    const domain = at === -1 ? null : raw.slice(at + 1).replace(/@/g, "").toLowerCase();
    const exact = domain ? domains.find((item) => item === domain) : undefined;
    const sellerOnGmail = form.role === "seller" && domain && domain !== CAMPUS_DOMAIN && BUYER_DOMAINS.includes(domain);
    let note = "";
    if (sellerOnGmail) note = `Sellers sign up with their @${CAMPUS_DOMAIN} email — we've switched it for you.`;
    else if (domain && !exact && !domains.some((item) => item.startsWith(domain))) note = `Only ${domains.map((item) => `@${item}`).join(" or ")} addresses can join.`;
    setForm({ ...form, emailUser: user, emailDomain: exact || form.emailDomain, emailTyped: exact || sellerOnGmail ? null : domain });
    setFieldErrors({ ...fieldErrors, email: note });
    // A new address needs a new code.
    if (otp.status !== "idle") setOtp(NO_OTP);
  };

  const handleDomainChange = (e) => {
    setForm({ ...form, emailDomain: e.target.value, emailTyped: null });
    setFieldErrors({ ...fieldErrors, email: "" });
    if (otp.status !== "idle") setOtp(NO_OTP);
  };

  // Switching to seller with a personal address moves the email back to the campus domain.
  const handleRoleChange = (e) => {
    const role = e.target.value;
    const keepsDomain = role !== "seller" || form.emailDomain === CAMPUS_DOMAIN;
    setForm({ ...form, role, emailDomain: keepsDomain ? form.emailDomain : CAMPUS_DOMAIN, emailTyped: null });
    if (!keepsDomain) {
      setFieldErrors({ ...fieldErrors, email: `Sellers sign up with their @${CAMPUS_DOMAIN} email.` });
      if (otp.status !== "idle") setOtp(NO_OTP);
    }
  };

  const sendCode = async () => {
    if (!/^[a-z0-9._%+-]+$/i.test(form.emailUser.trim()) || form.emailTyped != null) {
      setFieldErrors({ ...fieldErrors, email: form.emailTyped != null
        ? `Finish the address with ${domains.map((item) => `@${item}`).join(" or ")}${domains.length > 1 ? ", or pick it from the list" : ""}.`
        : "Enter the part of your email before @." });
      emailRef.current?.focus();
      return;
    }
    setFieldErrors({ ...fieldErrors, email: "" });
    setOtp((current) => ({ ...current, busy: true, error: "" }));
    try {
      const { data } = await authService.sendEmailCode(email);
      setOtp({ status: "sent", code: "", error: "", busy: false, resendAt: Date.now() + data.resend_in * 1000, devCode: data.dev_code || "", token: "" });
    } catch (err) {
      setOtp((current) => ({ ...current, busy: false }));
      setFieldErrors({ ...fieldErrors, email: apiError(err, "We couldn't send the code. Please try again.") });
    }
  };

  const verifyCode = async (code = otp.code) => {
    if (code.length !== 6) return setOtp((current) => ({ ...current, error: "Enter all 6 digits." }));
    setOtp((current) => ({ ...current, busy: true, error: "" }));
    try {
      const { data } = await authService.verifyEmailCode(email, code);
      setOtp((current) => ({ ...current, status: "verified", busy: false, token: data.email_token }));
    } catch (err) {
      setOtp((current) => ({ ...current, busy: false, code: "", error: apiError(err, "That code didn't work. Please try again.") }));
    }
  };

  const goTo = (next) => { setError(""); setStep(next); };

  const finishAccount = (e) => {
    e.preventDefault();
    const errors = {};
    const firstError = namePartError(form.first_name, "first name");
    const lastError = namePartError(form.last_name, "last name");
    if (firstError) errors.first_name = firstError;
    if (lastError) errors.last_name = lastError;
    if (form.emailTyped != null) errors.email = `Finish the address with ${domains.map((item) => `@${item}`).join(" or ")}.`;
    else if (!SKIP_OTP && !emailVerified) errors.email = otp.status === "sent" ? "Enter the 6-digit code we emailed you." : "Confirm your email first — tap “Send code”.";
    setFieldErrors(errors);
    if (!e.currentTarget.reportValidity() || Object.keys(errors).length) return;
    goTo(1);
  };

  const finishSecurity = (e) => {
    e.preventDefault();
    const errors = {};
    if (!passwordMeetsRules(form.password)) errors.password = "Your password needs 8+ characters, a letter and a number.";
    else if (form.password !== form.confirmPassword) errors.confirmPassword = "The passwords don't match.";
    if (!errors.password && !errors.confirmPassword && !recoveryQuestionsComplete(form.security_questions)) errors.security = "Answer the security question (2+ characters).";
    setFieldErrors(errors);
    if (!e.currentTarget.reportValidity() || Object.values(errors).some(Boolean)) return;
    if (isPublic) createAccount();
    else goTo(2);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    createAccount();
  };

  const createAccount = async () => {
    setLoading(true);
    setError("");
    try {
      await register({
        name: joinName({ first: form.first_name, middle: form.middle_name, last: form.last_name }), email, email_token: SKIP_OTP ? undefined : otp.token, password: form.password,
        security_questions: form.security_questions.map((item) => ({ question: item.question, answer: item.answer.trim() })),
        role: form.role,
        ...(isPublic ? {} : { campus_id: form.campus_id, affiliation: form.affiliation, department: form.department }),
        store_name: form.store_name, campus_location: form.campus_location,
        privacy_consent: form.privacy,
      });
      navigate("/account-status");
    } catch (err) {
      setError(apiError(err, "Registration failed. Please try again."));
      // The email confirmation lasts 30 minutes; after that the address must be confirmed again.
      if (err.response?.data?.code === "EMAIL_UNVERIFIED") setOtp(NO_OTP);
      // Send the person back to the step that holds the problem field.
      const message = `${err.response?.data?.error || ""} ${JSON.stringify(err.response?.data?.details || "")}`;
      if (/email|name/i.test(message)) setStep(0);
      else if (/password|security/i.test(message)) setStep(1);
    } finally {
      setLoading(false);
    }
  };

  // Data Privacy Act (RA 10173): shown on whichever step creates the account. The notice opens in a new tab so the form isn't lost.
  const consent = (
    <label className="reg-consent">
      <input type="checkbox" required checked={form.privacy} onChange={(event) => setForm({ ...form, privacy: event.target.checked })} />
      <span>I have read the <Link to="/privacy" target="_blank" rel="noopener">Privacy Notice</Link> and agree that Campus Market may collect and use my information as it describes.</span>
    </label>
  );

  const confirmState = !form.confirmPassword ? null : form.confirmPassword === form.password ? "match" : "mismatch";

  return (
    <AuthLayout title="Create your account" subtitle="Join Campus Market and start buying and selling today!">
      <ol className="reg-progress" aria-label="Sign-up steps">
        {steps.map((label, index) => (
          <li key={label} className={index < step ? "is-done" : index === step ? "is-current" : ""} aria-current={index === step ? "step" : undefined}>
            <span>{index < step ? <Check aria-hidden="true" /> : index + 1}</span>
            {label}
          </li>
        ))}
      </ol>

      {error && <div className="auth-error" role="alert">{error}</div>}

      {step === 0 ? (
        <form onSubmit={finishAccount} className="auth-form" noValidate={false}>
          <fieldset className="reg-roles">
            <legend>What brings you here?</legend>
            {ROLE_CARDS.map(({ value, title, text, icon: Icon }) => (
              <label key={value} className={`reg-role ${form.role === value ? "is-selected" : ""}`}>
                <input type="radio" name="role" value={value} checked={form.role === value} onChange={handleRoleChange} />
                <span className="reg-role-icon" aria-hidden="true"><Icon /></span>
                <span className="reg-role-text"><strong>{title}</strong><small>{text}</small></span>
                <span className="reg-role-check" aria-hidden="true"><Check /></span>
              </label>
            ))}
          </fieldset>

          <fieldset className="reg-name">
            <legend className="form-label">Full name <small>{isPublic ? "as on a valid ID" : "as it appears on your CSUCC ID"}</small></legend>
            {[
              ["first_name", "First name", "e.g. Juan", "given-name", true],
              ["middle_name", "Middle name", "e.g. Santos", "additional-name", false],
              ["last_name", "Last name", "e.g. Dela Cruz", "family-name", true],
            ].map(([key, label, placeholder, autoComplete, required]) => (
              <div className={`reg-name-part reg-name-part--${key}`} key={key}>
                <label htmlFor={`reg-${key}`}>{label}{!required && <em> (optional)</em>}</label>
                <div className="form-input-wrap">
                  {key === "first_name" && <User size={18} className="form-input-icon" aria-hidden="true" />}
                  <input id={`reg-${key}`} type="text" className="form-input" autoComplete={autoComplete} autoCapitalize="words" spellCheck={false}
                    placeholder={placeholder} value={form[key]} required={required} maxLength={40}
                    onChange={setName(key)} onBlur={tidyName(key)}
                    aria-invalid={Boolean(fieldErrors[key]) || undefined} aria-describedby={fieldErrors[key] ? `reg-${key}-error` : "reg-name-note"} />
                </div>
                {fieldErrors[key] && <p id={`reg-${key}-error`} className="field-note is-error" role="alert">{fieldErrors[key]}</p>}
              </div>
            ))}
            <p id="reg-name-note" className="field-note">Letters only — each name starts with a capital letter automatically.</p>
          </fieldset>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-email">{form.role === "seller" ? "CSUCC email" : "Email"}</label>
            <div className="email-row">
              <div className={`form-input-wrap email-field ${domains.length > 1 ? "has-domain-pick" : ""} ${emailVerified ? "is-verified" : ""}`}>
                <Mail size={18} className="form-input-icon" aria-hidden="true" />
                <input
                  id="reg-email" ref={emailRef} type="text" className="form-input" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false}
                  placeholder="juan.delacruz" value={emailBox} required maxLength={100}
                  aria-invalid={Boolean(fieldErrors.email) || undefined} aria-describedby="reg-email-note"
                  onChange={handleEmailChange}
                  onKeyDown={(e) => { if (!SKIP_OTP && e.key === "Enter" && otp.status === "idle") { e.preventDefault(); sendCode(); } }}
                />
                {domains.length > 1 ? (
                  <select className="email-domain" aria-label="Email domain" value={form.emailDomain} onChange={handleDomainChange}>
                    {domains.map((domain) => <option key={domain} value={domain}>@{domain}</option>)}
                  </select>
                ) : (
                  <span className="email-suffix" aria-hidden="true">@{CAMPUS_DOMAIN}</span>
                )}
              </div>
              {emailVerified && <span className="email-verified"><BadgeCheck aria-hidden="true" /> Verified</span>}
              {!SKIP_OTP && otp.status === "idle" && (
                <button type="button" className="btn btn-outline email-send" onClick={sendCode} disabled={otp.busy || !form.emailUser.trim()}>
                  {otp.busy ? "Sending…" : "Send code"}
                </button>
              )}
            </div>
            {/* While the code panel is open it says where the code went, so the note steps aside. */}
            {(fieldErrors.email || (!SKIP_OTP && otp.status !== "sent")) && (
              <p id="reg-email-note" className={`field-note ${fieldErrors.email ? "is-error" : ""}`} role={fieldErrors.email ? "alert" : undefined}>
                {fieldErrors.email || (emailVerified ? `${email} is confirmed.` : (form.role === "seller" ? "Sellers use their CSUCC email. We'll email a 6-digit code to confirm it." : "Use your CSUCC email or Gmail. We'll email a 6-digit code to confirm it."))}
              </p>
            )}

            {otp.status === "sent" && (
              <div className="otp-panel">
                <p id="reg-otp-label" className="otp-title">
                  <ShieldCheck aria-hidden="true" />
                  <span>Enter the code sent to <strong>{email}</strong></span>
                </p>
                <div className="otp-entry">
                  <OtpInput
                    value={otp.code} labelledBy="reg-otp-label" autoFocus invalid={Boolean(otp.error)} disabled={otp.busy}
                    onChange={(code) => setOtp((current) => ({ ...current, code, error: "" }))}
                    onComplete={verifyCode}
                  />
                  <button type="button" className="btn btn-primary" onClick={() => verifyCode()} disabled={otp.busy || otp.code.length !== 6}>
                    {otp.busy ? "Checking…" : "Confirm"}
                  </button>
                </div>
                {otp.error && <p className="field-note is-error" role="alert">{otp.error}</p>}
                <div className="otp-actions">
                  <ResendCode availableAt={otp.resendAt} onResend={sendCode} busy={otp.busy} />
                  <span className="otp-help">Not in your inbox? Check Spam. Expires in 10 min.</span>
                </div>
                <DevCodeHint code={otp.devCode} onUse={(code) => { setOtp((current) => ({ ...current, code })); verifyCode(code); }} />
              </div>
            )}
          </div>

          <button type="submit" className="btn btn-primary btn-lg reg-full">Continue <ArrowRight aria-hidden="true" /></button>
        </form>
      ) : step === 1 ? (
        <form onSubmit={finishSecurity} className="auth-form">
          <section className="reg-section" aria-labelledby="reg-password-title">
            <h2 id="reg-password-title" className="auth-section-title">Create your password</h2>
            <PasswordField
              id="reg-password" label="Password" autoComplete="new-password" placeholder="8+ characters" minLength={8} maxLength={100} required
              value={form.password} onChange={set("password")} show={showPass} onToggleShow={() => setShowPass(!showPass)}
              describedBy="reg-password-strength" invalid={Boolean(fieldErrors.password)}
            />
            <PasswordStrength id="reg-password-strength" value={form.password} />
            {fieldErrors.password && <p className="field-note is-error" role="alert">{fieldErrors.password}</p>}
            <div>
              <PasswordField
                id="confirm" label="Confirm password" autoComplete="new-password" placeholder="Type it again" required
                value={form.confirmPassword} onChange={set("confirmPassword")} show={showConfirm} onToggleShow={() => setShowConfirm(!showConfirm)}
                describedBy="confirm-note" invalid={confirmState === "mismatch" || Boolean(fieldErrors.confirmPassword)}
              />
              <p id="confirm-note" className={`field-note ${confirmState === "match" ? "is-ok" : confirmState === "mismatch" ? "is-error" : ""}`} aria-live="polite">
                {confirmState === "match" && <><Check aria-hidden="true" /> Passwords match</>}
                {confirmState === "mismatch" && <><X aria-hidden="true" /> {fieldErrors.confirmPassword || "Doesn't match yet"}</>}
              </p>
            </div>
          </section>

          <RecoveryQuestions idPrefix="reg" value={form.security_questions} onChange={(security_questions) => setForm({ ...form, security_questions })} />
          {fieldErrors.security && <p className="field-note is-error" role="alert">{fieldErrors.security}</p>}

          {isPublic && consent}
          <div className="reg-actions">
            <button type="button" className="btn btn-outline btn-lg" onClick={() => goTo(0)}><ArrowLeft aria-hidden="true" /> Back</button>
            {isPublic ? (
              <button type="submit" className="btn btn-primary btn-lg" disabled={loading}>{loading ? "Creating account…" : <>Create account <ArrowRight aria-hidden="true" /></>}</button>
            ) : (
              <button type="submit" className="btn btn-primary btn-lg">Continue <ArrowRight aria-hidden="true" /></button>
            )}
          </div>
          {isPublic && <p className="field-note reg-public-note">No CSUCC ID needed: you'll get a buyer ID automatically. An administrator approves new accounts before you can order.</p>}
        </form>
      ) : (
        <form onSubmit={handleSubmit} className="auth-form">
          <p className="reg-intro"><IdCard aria-hidden="true" /> An administrator checks your ID against CSUCC records. Only you and administrators can see it. Buying{form.role === "seller" ? " and selling" : ""} opens once you're approved.</p>
          <div className="reg-two">
            <div className="form-group">
              <label className="form-label" htmlFor="affiliation">Campus affiliation</label>
              <select id="affiliation" className="form-input form-select" value={form.affiliation} onChange={set("affiliation")}>
                <option value="student">Student</option><option value="faculty">Faculty</option><option value="employee">Employee</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="campus-id">Student / employee ID</label>
              <input id="campus-id" className="form-input" required minLength={3} maxLength={50} placeholder="e.g. 2024-01234" value={form.campus_id} onChange={set("campus_id")} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="department">College, program or office</label>
            <input id="department" className="form-input" required minLength={2} maxLength={120} placeholder="e.g. BS Information Technology" value={form.department} onChange={set("department")} />
          </div>
          {form.role === "seller" && (
            <fieldset className="reg-store">
              <legend><Store aria-hidden="true" /> Your campus stall</legend>
              <div className="reg-two">
                <div className="form-group">
                  <label className="form-label" htmlFor="store-name">Stall name</label>
                  <input id="store-name" className="form-input" required minLength={2} maxLength={100} placeholder="e.g. Brew Corner" value={form.store_name} onChange={set("store_name")} />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="store-location">Where buyers pick up</label>
                  <input id="store-location" className="form-input" required minLength={2} maxLength={150} placeholder="e.g. Main Canteen, Stall 4" value={form.campus_location} onChange={set("campus_location")} />
                </div>
              </div>
              <p className="reg-note">You start on the Free plan (5 listings). Your stall goes public after approval.</p>
            </fieldset>
          )}
          {consent}
          <div className="reg-actions">
            <button type="button" className="btn btn-outline btn-lg" onClick={() => goTo(1)} disabled={loading}><ArrowLeft aria-hidden="true" /> Back</button>
            <button type="submit" className="btn btn-primary btn-lg" disabled={loading}>{loading ? "Creating account…" : "Create account"}</button>
          </div>
        </form>
      )}

      <div className="auth-footer">
        <p>Already have an account? <Link to="/login">Log In</Link></p>
      </div>
    </AuthLayout>
  );
}
