// ===== LOGIN PAGE: the customer logs in to see their profile and bookings =====
// (The admin has a separate login at /admin.)
import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import api, { isUserLoggedIn, setUserToken } from "../api";
import PasswordInput from "../components/PasswordInput";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();

  // After logging in, go back to the page the visitor wanted (the booking page by default)
  const goTo = location.state?.from?.pathname || "/book";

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

      {/* Outside the box: forgot password on the left, create account on the right */}
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14 }}>
        <Link to="/forgot-password">Forgot password?</Link>
        <Link to="/register">Create account</Link>
      </div>
    </div>
  );
}