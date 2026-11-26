// ===== LOGIN PAGE: the customer logs in to see their profile and bookings =====
// (The admin has a separate login at /admin.)
import { useState } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import api, { isUserLoggedIn, setUserToken } from "../api";

// Optional "sample account" box (set in frontend/.env, see .env.example).
// Delete these two settings to hide the box.
const SAMPLE_USER = import.meta.env.VITE_ACCOUNT_USER;
const SAMPLE_PASSWORD = import.meta.env.VITE_ACCOUNT_PASSWORD;

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();

  // After logging in, go back to the page the visitor wanted (the booking page by default)
  const goTo = location.state?.from?.pathname || "/";

  // Already logged in? Go straight to the booking page.
  if (isUserLoggedIn()) return <Navigate to={goTo} replace />;

  const login = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);

    try {
      const res = await api.post("/account/login", { username, password });
      setUserToken(res.data.token);
      navigate(goTo, { replace: true });
    } catch (err) {
      setLoading(false);
      // The same message for a wrong username or a wrong password, so nothing is revealed
      setError(err?.response?.data?.message || "Cannot reach the server. Try again.");
    }
  };

  return (
    <div className="narrow auth-page">
      <h1 className="title">Log in</h1>
      <p className="subtitle">Log in to book a court and to see your bookings.</p>

      {params.get("expired") && <p className="notice">Your session ended. Log in again to continue.</p>}

      <form className="ticket" onSubmit={login}>
        <label className="field">
          Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </label>

        <label className="field">
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>

        <button className="btn btn-primary" disabled={loading}>
          {loading ? "Logging in..." : "Log in"}
        </button>

        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
      </form>

      {/* Sample account for presentations */}
      {SAMPLE_USER && SAMPLE_PASSWORD && (
        <aside className="demo-box">
          <h2>Sample account</h2>
          <dl>
            <div>
              <dt>Username</dt>
              <dd>{SAMPLE_USER}</dd>
            </div>
            <div>
              <dt>Password</dt>
              <dd>{SAMPLE_PASSWORD}</dd>
            </div>
          </dl>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setUsername(SAMPLE_USER);
              setPassword(SAMPLE_PASSWORD);
            }}
          >
            Fill in sample login
          </button>
        </aside>
      )}
    </div>
  );
}