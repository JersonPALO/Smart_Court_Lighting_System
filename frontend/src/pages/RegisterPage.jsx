// ===== CREATE ACCOUNT PAGE: a new customer signs up and is logged in =====
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { setUserToken } from "../api";
import PasswordInput from "../components/PasswordInput";

export default function RegisterPage() {
  const [form, setForm] = useState({ name: "", email: "", username: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError("");

    if (form.password !== form.confirm) {
      setError("The passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await api.post("/account/register", {
        name: form.name,
        email: form.email,
        username: form.username,
        password: form.password,
      });
      setUserToken(res.data.token);
      navigate("/book", { replace: true });
    } catch (err) {
      setLoading(false);
      setError(err?.response?.data?.message || "Cannot reach the server. Try again.");
    }
  };

  return (
    <div className="narrow auth-page">
      <h1 className="title">Create account</h1>
      <p className="subtitle">Sign up to book a court and see your bookings.</p>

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
        <PasswordInput label="Password" autoComplete="new-password" value={form.password} onChange={set("password")} />
        <PasswordInput label="Confirm password" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} />
        <p className="subtitle">Use at least 8 characters, with a letter and a number.</p>

        <button className="btn btn-primary" disabled={loading}>
          {loading ? "Creating account..." : "Create account"}
        </button>

        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
      </form>

      <p style={{ marginTop: 16 }}>
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </div>
  );
}