// ===== EDIT PROFILE PAGE: the customer changes their full name, email and username =====
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { setUserToken } from "../api";
import PasswordInput from "../components/PasswordInput";

export default function EditProfilePage() {
  const [form, setForm] = useState(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const first = setTimeout(async () => {
      try {
        const res = await api.get("/me");
        setForm({ name: res.data.name, email: res.data.email, username: res.data.username });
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
      const res = await api.post("/account/profile", { ...form, currentPassword: password });
      setUserToken(res.data.token); // a new login for the new username
      navigate("/profile", { replace: true });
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
          Full name
          <input value={form.name} onChange={set("name")} autoComplete="name" maxLength={60} required />
        </label>
        <label className="field">
          Email
          <input type="email" value={form.email} onChange={set("email")} autoComplete="email" maxLength={100} required />
        </label>
        <label className="field">
          Username
          <input value={form.username} onChange={set("username")} autoComplete="username" maxLength={30} required />
        </label>
        <PasswordInput label="Current password" value={password} onChange={(e) => setPassword(e.target.value)} />

        <button className="btn btn-primary" disabled={loading}>
          {loading ? "Saving..." : "Save changes"}
        </button>
        <Link className="btn btn-secondary" to="/profile">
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