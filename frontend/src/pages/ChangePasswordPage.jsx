// ===== CHANGE PASSWORD PAGE: the logged-in customer sets a new password =====
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { clearToken, clearUserToken } from "../api";
import PasswordInput from "../components/PasswordInput";

// area="user" is the customer, area="admin" is the administrator
export default function ChangePasswordPage({ area = "user" }) {
  const admin = area === "admin";
  const [current, setCurrent] = useState("");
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
      await api.post(admin ? "/admin/password" : "/account/password", { currentPassword: current, newPassword: next });
      // The server ended this login, so log in again with the new password
      if (admin) {
        clearToken();
        navigate("/admin?changed=1", { replace: true });
      } else {
        clearUserToken();
        navigate("/login?changed=1", { replace: true });
      }
    } catch (err) {
      setLoading(false);
      setError(err?.response?.data?.message || "Cannot reach the server. Try again.");
    }
  };

  return (
    <div className="narrow auth-page">
      <h1 className="title">Change password</h1>
      <p className="subtitle">Use at least 8 characters, with a letter and a number.</p>

      <form className="ticket" onSubmit={submit}>
        <PasswordInput label="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        <PasswordInput label="New password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        <PasswordInput label="Confirm new password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />

        <button className="btn btn-primary" disabled={loading}>
          {loading ? "Saving..." : "Change password"}
        </button>
        <Link className="btn btn-secondary" to={admin ? "/dashboard" : "/profile"}>
          Cancel
        </Link>

        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}