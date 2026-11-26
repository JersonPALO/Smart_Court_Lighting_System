// ===== ADMIN LOGIN =====
import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import api, { isLoggedIn, setToken } from "../api";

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
    <div className="narrow">
      <h1 className="title">Admin login</h1>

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
    </div>
  );
}
