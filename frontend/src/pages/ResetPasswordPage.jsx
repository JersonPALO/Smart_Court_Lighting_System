// ===== RESET PASSWORD PAGE: opened from the link in the email =====
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../api";
import PasswordInput from "../components/PasswordInput";

// area="admin" resets the admin password
export default function ResetPasswordPage({ area = "user" }) {
  const admin = area === "admin";
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError("");

    if (next !== confirm) {
      setError("The new passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      await api.post(admin ? "/admin/reset" : "/account/reset", { token, newPassword: next });
      navigate(admin ? "/admin?changed=1" : "/login?changed=1", { replace: true });
    } catch (err) {
      setLoading(false);
      setError(err?.response?.data?.message || "Cannot reach the server. Try again.");
    }
  };

  if (!token) {
    return (
      <div className="narrow auth-page">
        <h1 className="title">Reset password</h1>
        <p className="notice notice-alert">This reset link is not valid.</p>
        <Link to={admin ? "/admin/forgot-password" : "/forgot-password"}>Ask for a new link</Link>
      </div>
    );
  }

  return (
    <div className="narrow auth-page">
      <h1 className="title">Reset password</h1>
      <p className="subtitle">Use at least 8 characters, with a letter and a number.</p>

      <form className="ticket" onSubmit={submit}>
        <PasswordInput label="New password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        <PasswordInput label="Confirm new password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />

        <button className="btn btn-primary" disabled={loading}>
          {loading ? "Saving..." : "Reset password"}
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