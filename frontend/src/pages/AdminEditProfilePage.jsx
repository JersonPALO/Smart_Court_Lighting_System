// ===== EDIT ADMIN PROFILE: username, role title and email =====
// The email is where the "forgot password" link of the admin login is sent.
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api";
import PasswordInput from "../components/PasswordInput";

export default function AdminEditProfilePage() {
  const [form, setForm] = useState(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const first = setTimeout(async () => {
      try {
        const res = await api.get("/admin/profile");
        setForm({ username: res.data.username, title: res.data.title, email: res.data.email });
      } catch {
        setError("Cannot load your profile. Check your connection.");
      }
    }, 0);
    return () => clearTimeout(first);
  }, []);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);

    try {
      await api.post("/admin/profile", { ...form, currentPassword: password });
      navigate("/admin/profile", { replace: true });
    } catch (err) {
      setLoading(false);
      setError(err?.response?.data?.message || "Cannot reach the server. Try again.");
    }
  };

  if (!form) return <p className="subtitle">{error || "Loading your profile..."}</p>;

  return (
    <div className="narrow auth-page">
      <h1 className="title">Edit profile</h1>
      <p className="subtitle">Enter your current password to save the changes.</p>

      <form className="ticket" onSubmit={submit}>
        <label className="field">
          Username
          <input value={form.username} onChange={set("username")} autoComplete="username" maxLength={30} required />
        </label>
        <label className="field">
          Role
          <input value={form.title} onChange={set("title")} maxLength={40} required />
        </label>
        <p className="subtitle">The role is only the title shown on your profile. It does not change what you can do.</p>
        <label className="field">
          Email
          <input type="email" value={form.email} onChange={set("email")} autoComplete="email" maxLength={100} required />
        </label>
        <PasswordInput label="Current password" value={password} onChange={(e) => setPassword(e.target.value)} />

        <button className="btn btn-primary" disabled={loading}>
          {loading ? "Saving..." : "Save changes"}
        </button>
        <Link className="btn btn-secondary" to="/admin/profile">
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