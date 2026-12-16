// ===== PROFILE PAGE: the logged-in customer's details and their own bookings =====
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { clearUserToken } from "../api";

const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

// Words shown for each booking status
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

const formatDate = (value) =>
  value ? new Date(value).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }) : "-";

export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [bookings, setBookings] = useState(null);
  const [failed, setFailed] = useState(false);
  const navigate = useNavigate();

  // Load the profile and the bookings together
  const load = useCallback(async () => {
    try {
      const [me, mine] = await Promise.all([api.get("/me"), api.get("/me/bookings")]);
      setProfile(me.data);
      setBookings(mine.data.bookings);
      setFailed(false);
    } catch {
      // An expired login is handled in api.js, anything else is a connection problem
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    return () => clearTimeout(first);
  }, [load]);

  // Log out on the server (the token stops working) and in this browser
  const logout = async () => {
    try {
      await api.post("/account/logout");
    } catch (err) {
      console.error(err);
    } finally {
      clearUserToken();
      navigate("/login");
    }
  };

  if (!profile) {
    return <p className="subtitle">{failed ? "Cannot load your profile. Check your connection." : "Loading your profile..."}</p>;
  }

  const initial = (profile.name || profile.username).charAt(0).toUpperCase();

  return (
    <>
      <div className="profile-card">
        <div className="profile-head">
          <span className="profile-initial" aria-hidden="true">
            {initial}
          </span>
          <div>
            <h1 className="profile-name">{profile.name}</h1>
            <div className="profile-user">@{profile.username}</div>
          </div>
        </div>

        <dl className="receipt-rows">
          <div>
            <dt>Full name</dt>
            <dd>{profile.name}</dd>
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
        <Link className="btn btn-primary" to="/book">
          Go back
        </Link>
        <Link className="btn btn-secondary" to="/change-password">
          Change password
        </Link>
        <Link className="btn btn-secondary" to="/edit-profile">
          Edit
        </Link>
        <button className="btn btn-secondary" onClick={logout}>
          Log out
        </button>
      </div>

      <h2 className="section-title">My bookings</h2>

      {failed && (
        <p className="notice" role="alert">
          Connection lost. Showing the last data received.
        </p>
      )}

      {bookings.length === 0 ? (
        <p className="subtitle">No bookings yet. Book a court while you are logged in and it will appear here.</p>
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
                  <td>{[item.lightCovered && "Covered", item.lightOpen && "Open"].filter(Boolean).join(" + ") || "None"}</td>
                  <td>{item.durationHours}</td>
                  <td>{money.format(item.amount / 100)}</td>
                  <td>
                    <span className={`badge badge-${item.status}`}>{STATUS_LABELS[item.status] || item.status}</span>
                  </td>
                  <td>{formatDate(item.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}