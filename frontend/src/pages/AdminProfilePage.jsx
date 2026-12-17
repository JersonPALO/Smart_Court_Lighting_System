// ===== ADMIN PROFILE: account details, edit/password forms, and full admin activity log =====
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";

const ADMIN_ACTIVITY_LABELS = {
  admin_login: { label: "Logged in", tone: "paid" },
  admin_login_failed: { label: "Failed login attempt", tone: "refund_needed" },
  admin_logout: { label: "Logged out", tone: "cancelled" },
  court_reset: { label: "Reset court", tone: "pending_payment" },
  refund_removed: { label: "Cleared refund notice", tone: "paid" },
  admin_profile_updated: { label: "Updated profile", tone: "paid" },
  admin_profile_edit_failed: { label: "Failed profile edit", tone: "refund_needed" },
  admin_password_changed: { label: "Changed password", tone: "paid" },
  admin_password_change_failed: { label: "Failed password change", tone: "refund_needed" },
  admin_reset_requested: { label: "Requested password reset", tone: "pending_payment" },
  admin_password_reset: { label: "Reset password", tone: "paid" },

  // Customer activity
  account_created: { label: "Account created", tone: "paid" },
  customer_login: { label: "Logged in", tone: "paid" },
  login_failed: { label: "Failed login attempt", tone: "refund_needed" },
  booking_created: { label: "Created booking", tone: "pending_payment" },
  booking_cancelled: { label: "Cancelled booking", tone: "cancelled" },
  payment_confirmed: { label: "Payment confirmed", tone: "paid" },
  refund_needed: { label: "Payment refund needed", tone: "refund_needed" },
  profile_updated: { label: "Updated profile", tone: "paid" },
  profile_edit_failed: { label: "Failed profile edit", tone: "refund_needed" },
  password_changed: { label: "Changed password", tone: "paid" },
  password_change_failed: { label: "Failed password change", tone: "refund_needed" },
  password_reset_requested: { label: "Requested password reset", tone: "pending_payment" },
  password_reset: { label: "Reset password", tone: "paid" },
};

const formatDate = (value) =>
  value ? new Date(value).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }) : "Never";

function formatActivityDetails(action, details) {
  if (!details) return "-";
  if (action === "court_reset") {
    const [courtKey, refundRef] = details.split(" ");
    const courtName = courtKey === "covered" ? "Covered court" : courtKey === "open" ? "Open court" : courtKey;
    return refundRef ? `${courtName} · Refund ${refundRef}` : courtName;
  }
  return details;
}

// Updates the admin's JWT regardless of which storage or key name api.js uses
function replaceAdminToken(newToken) {
  if (!newToken) return;
  for (const store of [localStorage, sessionStorage]) {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      const val = store.getItem(key);
      if (typeof val === "string" && val.startsWith("eyJ")) {
        try {
          const payload = JSON.parse(atob(val.split(".")[1]));
          if (payload?.role === "admin") {
            store.setItem(key, newToken);
          }
        } catch {
          // Ignore non-JWT values
        }
      }
    }
  }
  if (api.defaults?.headers?.common?.Authorization) {
    api.defaults.headers.common.Authorization = `Bearer ${newToken}`;
  }
}

function PasswordInput({ value, onChange, required = false, autoComplete }) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="password-wrap">
      <input
        type={visible ? "text" : "password"}
        value={value}
        onChange={onChange}
        required={required}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
      >
        {visible ? (
          <svg
            viewBox="0 0 24 24"
            width="19"
            height="19"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
            <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
            <line x1="1" y1="1" x2="23" y2="23" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            width="19"
            height="19"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  );
}

export default function AdminProfilePage() {
  const navigate = useNavigate();

  const [profile, setProfile] = useState(null);
  const [activities, setActivities] = useState([]);
  const [customers, setCustomers] = useState([]); // for the activity filter
  const [who, setWho] = useState("all"); // "all", "admin" or a customer username
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [mode, setMode] = useState(null); // "edit" | "password" | null
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  const [editForm, setEditForm] = useState({ username: "", title: "", email: "", currentPassword: "" });
  const [pwForm, setPwForm] = useState({ currentPassword: "", newPassword: "" });

  const loadAll = useCallback(async () => {
    try {
      const profileRes = await api.get("/admin/profile");
      setProfile(profileRes.data);
      setEditForm({
        username: profileRes.data.username || "",
        title: profileRes.data.title || "",
        email: profileRes.data.email || "",
        currentPassword: "",
      });
      setError("");
    } catch {
      setError("Failed to load the admin profile.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => void loadAll(), 0);
    return () => clearTimeout(id);
  }, [loadAll]);

  // The list of customers for the filter (the demo account cannot see it)
  useEffect(() => {
    const id = setTimeout(async () => {
      try {
        const res = await api.get("/admin/activity/users");
        setCustomers(res.data.users || []);
      } catch {
        setCustomers([]);
      }
    }, 0);
    return () => clearTimeout(id);
  }, []);

  // Load the activity log again whenever the filter changes
  const loadActivities = useCallback(async () => {
    try {
      const res = await api.get("/admin/activity", { params: { who } });
      setActivities(res.data.activities || []);
    } catch {
      setActivities([]);
    }
  }, [who]);

  useEffect(() => {
    const id = setTimeout(() => void loadActivities(), 0);
    return () => clearTimeout(id);
  }, [loadActivities]);

  const handleLogout = async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      // Clear local session even if the request fails
    }
    for (const store of [localStorage, sessionStorage]) {
      for (let i = store.length - 1; i >= 0; i--) {
        const key = store.key(i);
        const val = store.getItem(key);
        if (typeof val === "string" && val.startsWith("eyJ")) {
          try {
            const payload = JSON.parse(atob(val.split(".")[1]));
            if (payload?.role === "admin" || payload?.role === "demo") store.removeItem(key);
          } catch {
            // Ignore non-JWT values
          }
        }
      }
    }
    navigate("/admin");
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setNotice("");
    setBusy(true);
    try {
      await api.post("/admin/profile", editForm);
      setMode(null);
      setNotice("Profile updated.");
      await loadAll();
      await loadActivities();
    } catch (err) {
      setFormError(err.response?.data?.message || "Could not update the profile.");
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setNotice("");
    setBusy(true);
    try {
      const res = await api.post("/admin/password", pwForm);
      replaceAdminToken(res.data?.token);
      setMode(null);
      setPwForm({ currentPassword: "", newPassword: "" });
      setNotice("Password changed.");
      await loadAll();
      await loadActivities();
    } catch (err) {
      setFormError(err.response?.data?.message || "Could not change the password.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <p className="subtitle">Loading profile...</p>;
  if (error || !profile) return <p className="error-text">{error || "Profile not found."}</p>;

  const isDemo = profile.role === "demo";
  const initial = (profile.title || profile.username || "A").trim().charAt(0).toUpperCase();

  return (
    <>
      <div className="profile-card">
        <div className="profile-head">
          <div className="profile-initial" aria-hidden="true">
            {initial}
          </div>
          <div>
            <div className="profile-name">{profile.title || "Administrator"}</div>
            <div className="profile-user">@{profile.username}</div>
          </div>
        </div>

        <dl className="receipt-rows">
          <div>
            <dt>Username</dt>
            <dd>{profile.username}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{profile.title || "Administrator"}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{profile.email || "-"}</dd>
          </div>
          <div>
            <dt>Last login</dt>
            <dd>{formatDate(profile.lastLogin)}</dd>
          </div>
          <div>
            <dt>Password changed</dt>
            <dd>{formatDate(profile.passwordChangedAt)}</dd>
          </div>
        </dl>
      </div>

      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={() => navigate("/admin")}>
          Go back
        </button>
        {!isDemo && (
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setFormError("");
                setPwForm({ currentPassword: "", newPassword: "" });
                setMode(mode === "password" ? null : "password");
              }}
            >
              Change password
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setFormError("");
                setEditForm({
                  username: profile.username || "",
                  title: profile.title || "",
                  email: profile.email || "",
                  currentPassword: "",
                });
                setMode(mode === "edit" ? null : "edit");
              }}
            >
              Edit
            </button>
          </>
        )}
        <button type="button" className="btn btn-secondary" onClick={handleLogout}>
          Log out
        </button>
      </div>

      {notice && <p className="success-text">{notice}</p>}

      {mode === "edit" && !isDemo && (
        <form className="ticket narrow" style={{ marginTop: 20 }} onSubmit={handleEditSubmit}>
          <h2>Edit admin profile</h2>
          <label className="field">
            Username
            <input
              type="text"
              value={editForm.username}
              onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
              required
            />
          </label>
          <label className="field">
            Role
            <input
              type="text"
              value={editForm.title}
              onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
              required
            />
          </label>
          <label className="field">
            Email
            <input
              type="email"
              value={editForm.email}
              onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
              required
            />
          </label>
          <label className="field">
            Current password
            <PasswordInput
              value={editForm.currentPassword}
              onChange={(e) => setEditForm({ ...editForm, currentPassword: e.target.value })}
              autoComplete="current-password"
              required
            />
          </label>
          {formError && <p className="error-text">{formError}</p>}
          <div className="actions" style={{ marginTop: 4 }}>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Saving..." : "Save changes"}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setMode(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {mode === "password" && !isDemo && (
        <form className="ticket narrow" style={{ marginTop: 20 }} onSubmit={handlePasswordSubmit}>
          <h2>Change password</h2>
          <label className="field">
            Current password
            <PasswordInput
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
              autoComplete="current-password"
              required
            />
          </label>
          <label className="field">
            New password
            <PasswordInput
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
              autoComplete="new-password"
              required
            />
          </label>
          {formError && <p className="error-text">{formError}</p>}
          <div className="actions" style={{ marginTop: 4 }}>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Updating..." : "Update password"}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setMode(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* ===== ACTIVITY LOG (admin and customers) ===== */}
      <h2 className="section-title">Activity log</h2>

      {!isDemo && (
        <div className="toolbar">
          <label className="field">
            Show activity of
            <select value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="all">All activity</option>
              <option value="admin">Admin</option>
              {customers.map((customer) => (
                <option key={customer.username} value={customer.username}>
                  {customer.name ? `${customer.name} (@${customer.username})` : `@${customer.username}`}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {activities.length === 0 ? (
        <p className="subtitle">No activity recorded yet.</p>
      ) : (
        <>
          <p className="result-count">Showing the latest {activities.length} activities</p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Who</th>
                  <th>Activity</th>
                  <th>Details</th>
                  <th>Date &amp; Time</th>
                </tr>
              </thead>
              <tbody>
                {activities.map((item) => {
                  const info = ADMIN_ACTIVITY_LABELS[item.action] || {
                    label: item.action.replace(/_/g, " "),
                    tone: "cancelled",
                  };
                  return (
                    <tr key={item.id}>
                      <td>{item.actor}</td>
                      <td>
                        <span className={`badge badge-${info.tone}`}>{info.label}</span>
                      </td>
                      <td>{formatActivityDetails(item.action, item.details)}</td>
                      <td>{formatDate(item.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}