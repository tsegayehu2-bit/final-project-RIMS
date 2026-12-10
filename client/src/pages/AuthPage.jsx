import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, BookOpenCheck, Eye, EyeOff, FlaskConical, Lightbulb, LockKeyhole, UsersRound } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { api, getErrorMessage } from "../services/api.js";

export default function AuthPage({ register = false, mode }) {
  const { user, login, register: createAccount } = useAuth();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const flow = mode || (register ? "register" : "login");
  if (user && flow !== "reset" && flow !== "forgot") return <Navigate to="/app" replace />;
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form.entries());
    if (flow === "login") values.rememberMe = rememberMe;
    try {
      if (flow === "register") {
        await createAccount(values);
        navigate("/app");
      } else if (flow === "forgot") {
        const { data } = await api.post("/auth/forgot-password", values);
        setNotice(data.message);
      } else if (flow === "reset") {
        const { data } = await api.post("/auth/reset-password", { token: searchParams.get("token"), password: values.password });
        setNotice(data.message);
      } else {
        await login(values);
        navigate("/app");
      }
    } catch (requestError) { setError(getErrorMessage(requestError)); }
    finally { setBusy(false); }
  }
  return (
    <main className={`auth-page auth-page-${flow}`}>
      <section className="auth-brand-panel">
        <Link to="/" className="auth-brand" aria-label="MAU-RIMS home">
          <img className="auth-brand-mark" src="/mau-logo.jpg" alt="" aria-hidden="true" />
          <span><b>MAU-RIMS</b><small>Mekdela Amba University</small></span>
        </Link>
        <div className="auth-brand-copy">
          <span className="auth-kicker"><i /> RESEARCH WITH PURPOSE</span>
          <h1>Bringing University Research Into Focus.</h1>
          <p>A secure and intelligent research management platform connecting researchers, research proposals, projects, publications, funding, and academic collaboration.</p>
        </div>
        <div className="auth-features" aria-label="Platform capabilities">
          <div><FlaskConical size={18} /><span>Research Management</span></div>
          <div><UsersRound size={18} /><span>Project Collaboration</span></div>
          <div><Lightbulb size={18} /><span>Academic Innovation</span></div>
        </div>
        <div className="auth-decoration" aria-hidden="true"><i /><i /><i /><i /></div>
        <span className="auth-brand-foot">MEKDELA AMBA UNIVERSITY <span>·</span> ETHIOPIA</span>
      </section>
      <section className="auth-form-panel">
        <Link to="/" className="auth-back-link"><ArrowLeft size={16} /> Back to Home</Link>
        <div className="auth-form-wrap">
          <span className="auth-form-symbol"><LockKeyhole size={19} /></span>
          <span className="auth-form-eyebrow">{flow === "register" ? "JOIN THE RESEARCH COMMUNITY" : flow === "login" ? "YOUR RESEARCH WORKSPACE" : "ACCOUNT SECURITY"}</span>
          <h2>{flow === "register" ? "Create your account" : flow === "login" ? "Welcome Back" : flow === "forgot" ? "Forgot your password?" : "Choose a new password"}</h2>
          <p className="auth-form-intro">{flow === "register" ? "Create an account to submit and manage your research." : flow === "login" ? "Sign in to your MAU-RIMS account to continue." : flow === "forgot" ? "We’ll email a secure reset link if the account is registered." : "Choose a new password for your account."}</p>
          <form className="auth-form-fields" onSubmit={submit}>
            {flow === "register" && <label>Full name<input name="name" required minLength="2" maxLength="120" autoComplete="name" placeholder="Your full name" /></label>}
            {["register", "login", "forgot"].includes(flow) && <label>University email address<input name="email" type="email" required autoComplete="email" placeholder="name@mau.edu.et" /></label>}
            {flow === "register" && <label>Department <span className="optional">OPTIONAL</span><input name="department" maxLength="120" placeholder="Your department" /></label>}
            {["register", "login", "reset"].includes(flow) && <label>{flow === "reset" ? "New password" : "Password"}<span className="auth-password-field"><input name="password" type={showPassword ? "text" : "password"} required minLength={flow === "login" ? 1 : 8} autoComplete={flow === "login" ? "current-password" : "new-password"} placeholder={flow === "reset" ? "At least 8 characters" : "Enter your password"} /><button className="auth-password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></label>}
            {flow === "register" && <p className="field-note">New accounts are registered as Principal Investigators. An administrator can update your role.</p>}
            {flow === "login" && <div className="auth-form-options"><label className="auth-remember"><input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} /> Remember me</label><Link to="/forgot-password">Forgot password?</Link></div>}
            {error && <div className="alert alert-error" role="alert">{error}</div>}
            {notice && <div className="alert alert-success" role="status">{notice}</div>}
            <button className="auth-submit" type="submit" disabled={busy || (flow === "reset" && !searchParams.get("token"))}>{busy && <span className="auth-spinner" aria-hidden="true" />}{busy ? "Please wait…" : flow === "register" ? "Create account" : flow === "forgot" ? "Send reset link" : flow === "reset" ? "Update password" : "Sign In"}<ArrowRight size={17} /></button>
          </form>
          {flow === "reset" && notice && <p className="auth-form-switch"><Link to="/login">Return to sign in</Link></p>}
          {["register", "login"].includes(flow) && <p className="auth-form-switch">{flow === "register" ? "Already have an account?" : "Don’t have an account?"} <Link to={flow === "register" ? "/login" : "/register"}>{flow === "register" ? "Sign in" : "Create an account"}</Link></p>}
          <div className="auth-form-assurance"><BookOpenCheck size={15} /> Secure access for the MAU research community</div>
        </div>
      </section>
    </main>
  );
}
