// ===== ADMIN LOGIN =====
import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import api, { isLoggedIn, setToken } from "../api";
import PasswordInput from "../components/PasswordInput";

// Optional demo login shown on this page (set in frontend/.env, see .env.example).
// Remove these two settings to hide the demo box.
const DEMO_USER = import.meta.env.VITE_DEMO_USER;
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD;

export default function AdminLoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [params] = useSearchParams();

  // Already logged in? Go straight to the dashboard.
  if (isLoggedIn()) return <Navigate to="/dashboard" replace />;

  const login = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);

    try {
      const res = await api.post("/auth/login", { username, password });
      setToken(res.data.token);
      navigate("/dashboard");
    } catch (err) {
      setLoading(false);
      // Same message for a wrong username or password, so nothing is revealed
      setError(err?.response?.data?.message || "Cannot reach the server. Try again.");
    }
  };

  return (
    <div className="narrow auth-page">
      <h1 className="title">Admin login</h1>

      {params.get("expired") && <p className="notice">Your session ended. Log in again to continue.</p>}
      {params.get("changed") && <p className="notice">Password changed. Log in with your new password.</p>}

      <form className="ticket" onSubmit={login}>
        <label className="field">
          Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </label>

        <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} />

        <button className="btn btn-primary" disabled={loading}>
          {loading ? "Logging in..." : "Log in"}
        </button>

        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
      </form>

      <p style={{ textAlign: "center", margin: "16px 0 0" }}>
        <Link to="/admin/forgot-password">Forgot password?</Link>
      </p>

      {/* Demo account: a view-only login for presentations */}
      {DEMO_USER && DEMO_PASSWORD && (
        <aside className="demo-box">
          <h2>Demo account</h2>
          <p>View only. You can look at the dashboard, but customer names are hidden and resetting is turned off.</p>
          <dl>
            <div>
              <dt>Username</dt>
              <dd>{DEMO_USER}</dd>
            </div>
            <div>
              <dt>Password</dt>
              <dd>{DEMO_PASSWORD}</dd>
            </div>
          </dl>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setUsername(DEMO_USER);
              setPassword(DEMO_PASSWORD);
            }}
          >
            Fill in demo login
          </button>
        </aside>
      )}

      <div className="auth-back">
        <Link className="btn btn-secondary" to="/">
          Go back
        </Link>
      </div>
    </div>
  );
}