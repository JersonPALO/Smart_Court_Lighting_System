// ===== FORGOT PASSWORD PAGE: asks for the email and sends a reset link =====
import { useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);

    try {
      const res = await api.post("/account/forgot", { email });
      setDone(res.data.message);
    } catch (err) {
      setError(err?.response?.data?.message || "Cannot reach the server. Try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="narrow auth-page">
      <h1 className="title">Forgot password</h1>
      <p className="subtitle">Enter the email of your account and we will send you a link to choose a new password.</p>

      {done ? (
        <p className="notice">{done}</p>
      ) : (
        <form className="ticket" onSubmit={submit}>
          <label className="field">
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={100} required />
          </label>

          <button className="btn btn-primary" disabled={loading}>
            {loading ? "Sending..." : "Send reset link"}
          </button>

          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
        </form>
      )}

      <p style={{ marginTop: 16 }}>
        <Link to="/login">Back to log in</Link>
      </p>
    </div>
  );
}