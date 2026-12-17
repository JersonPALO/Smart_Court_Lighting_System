// ===== CUSTOMER PROFILE: account details, edit/password forms, and Booking history / Activity log switch =====
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";

const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

const STATUS_LABELS = {
  pending_payment: "Waiting for payment",
  paid: "Paid, in use",
  completed: "Completed",
  cancelled: "Cancelled",
  expired: "Expired",
  refund_needed: "Refund needed",
  refunded: "Refunded",
  reset_refund_needed: "Reset, refund needed",
};

const ACTIVITY_LABELS = {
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
  value ? new Date(value).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }) : "-";

// Updates the customer's JWT regardless of which storage or key name api.js uses
function replaceUserToken(newToken) {
  if (!newToken) return;
  for (const store of [localStorage, sessionStorage]) {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      const val = store.getItem(key);
      if (typeof val === "string" && val.startsWith("eyJ")) {
        try {
          const payload = JSON.parse(atob(val.split(".")[1]));
          if (payload?.role === "user") {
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

// Password input with an eye button to show/hide what is typed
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

export default function ProfilePage() {
  const navigate = useNavigate();

  const [profile, setProfile] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Toggle between "bookings" (Booking history) and "activity" (Activity log)
  const [activeTab, setActiveTab] = useState("bookings");

  // Inline forms for Edit Profile and Change Password
  const [mode, setMode] = useState(null); // "edit" | "password" | null
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  const [editForm, setEditForm] = useState({ name: "", email: "", username: "", currentPassword: "" });
  const [pwForm, setPwForm] = useState({ currentPassword: "", newPassword: "" });

  const loadAll = useCallback(async () => {
    try {
      const [meRes, bookingsRes, activityRes] = await Promise.all([
        api.get("/me"),
        api.get("/me/bookings"),
        api.get("/me/activity"),
      ]);
      setProfile(meRes.data);
      setBookings(bookingsRes.data.bookings || []);
      setActivities(activityRes.data.activities || []);
      setEditForm({
        name: meRes.data.name || "",
        email: meRes.data.email || "",
        username: meRes.data.username || "",
        currentPassword: "",
      });
      setError("");
    } catch {
      setError("Failed to load your profile.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => void loadAll(), 0);
    return () => clearTimeout(id);
  }, [loadAll]);

  const handleLogout = async () => {
    try {
      await api.post("/account/logout");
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
            if (payload?.role === "user") store.removeItem(key);
          } catch {
            // Ignore non-JWT values
          }
        }
      }
    }
    navigate("/login");
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setNotice("");
    setBusy(true);
    try {
      const res = await api.post("/account/profile", editForm);
      replaceUserToken(res.data?.token);
      setMode(null);
      setNotice("Profile updated.");
      await loadAll();
    } catch (err) {
      setFormError(err.response?.data?.message || "Could not update your profile.");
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
      const res = await api.post("/account/password", pwForm);
      replaceUserToken(res.data?.token);
      setMode(null);
      setPwForm({ currentPassword: "", newPassword: "" });
      setNotice("Password changed.");
      await loadAll();
    } catch (err) {
      setFormError(err.response?.data?.message || "Could not change your password.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <p className="subtitle">Loading profile...</p>;
  if (error || !profile) return <p className="error-text">{error || "Profile not found."}</p>;

  const initial = (profile.name || profile.username || "?").trim().charAt(0).toUpperCase();

  return (
    <>
      <div className="profile-card">
        <div className="profile-head">
          <div className="profile-initial" aria-hidden="true">
            {initial}
          </div>
          <div>
            <div className="profile-name">{profile.name || profile.username}</div>
            <div className="profile-user">@{profile.username}</div>
          </div>
        </div>

        <dl className="receipt-rows">
          <div>
            <dt>Full name</dt>
            <dd>{profile.name || "-"}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{profile.email || "-"}</dd>
          </div>
          <div>
            <dt>Username</dt>
            <dd>{profile.username}</dd>
          </div>
          <div>
            <dt>Member since</dt>
            <dd>{formatDate(profile.createdAt)}</dd>
          </div>
        </dl>
      </div>

      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={() => navigate(-1)}>
          Go back
        </button>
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
              name: profile.name || "",
              email: profile.email || "",
              username: profile.username || "",
              currentPassword: "",
            });
            setMode(mode === "edit" ? null : "edit");
          }}
        >
          Edit
        </button>
        <button type="button" className="btn btn-secondary" onClick={handleLogout}>
          Log out
        </button>
      </div>

      {notice && <p className="success-text">{notice}</p>}

      {mode === "edit" && (
        <form className="ticket narrow" style={{ marginTop: 20 }} onSubmit={handleEditSubmit}>
          <h2>Edit profile</h2>
          <label className="field">
            Full name
            <input
              type="text"
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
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
            Username
            <input
              type="text"
              value={editForm.username}
              onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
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

      {mode === "password" && (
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

      {/* ===== HEADER + TOP-RIGHT SWITCH BUTTON OUTSIDE THE BOX ===== */}
      <div className="section-bar">
        <h2 className="section-title">
          {activeTab === "bookings" ? "Booking history" : "Activity log"}
        </h2>

        <button
          type="button"
          className="view-switch"
          onClick={() => setActiveTab((prev) => (prev === "bookings" ? "activity" : "bookings"))}
          aria-label={`Switch to ${activeTab === "bookings" ? "Activity log" : "Booking history"}`}
        >
          <span className={activeTab === "bookings" ? "is-active" : ""}>Booking history</span>
          <svg
            className="view-switch-icon"
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M16 3l4 4-4 4" />
            <path d="M20 7H4" />
            <path d="M8 21l-4-4 4-4" />
            <path d="M4 17h16" />
          </svg>
          <span className={activeTab === "activity" ? "is-active" : ""}>Activity log</span>
        </button>
      </div>

      {/* ===== BOOKING HISTORY OR ACTIVITY LOG BOX ===== */}
      {activeTab === "bookings" ? (
        bookings.length === 0 ? (
          <p className="subtitle">You have no bookings yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Courts</th>
                  <th>Lights</th>
                  <th>Hours</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Booked</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((item) => (
                  <tr key={item.bookingRef}>
                    <td>{item.bookingRef}</td>
                    <td>{[item.bookCovered && "Covered", item.bookOpen && "Open"].filter(Boolean).join(" + ")}</td>
                    <td>
                      {[item.lightCovered && "Covered", item.lightOpen && "Open"].filter(Boolean).join(" + ") || "None"}
                    </td>
                    <td>{item.durationHours}</td>
                    <td>{money.format(item.amount / 100)}</td>
                    <td>
                      <span className={`badge badge-${item.status}`}>
                        {STATUS_LABELS[item.status] || item.status}
                      </span>
                    </td>
                    <td>{formatDate(item.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : activities.length === 0 ? (
        <p className="subtitle">No activity recorded yet.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Activity</th>
                <th>Details</th>
                <th>Date &amp; Time</th>
              </tr>
            </thead>
            <tbody>
              {activities.map((item) => {
                const info = ACTIVITY_LABELS[item.action] || {
                  label: item.action.replace(/_/g, " "),
                  tone: "cancelled",
                };
                return (
                  <tr key={item.id}>
                    <td>
                      <span className={`badge badge-${info.tone}`}>{info.label}</span>
                    </td>
                    <td>{item.details || "-"}</td>
                    <td>{formatDate(item.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
