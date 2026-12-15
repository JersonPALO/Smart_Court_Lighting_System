// ===== ADMIN PROFILE PAGE: who is logged in, change password and log out =====
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { clearToken } from "../api";

const formatDate = (value) =>
  value ? new Date(value).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }) : null;

export default function AdminProfilePage() {
  const [profile, setProfile] = useState(null);
  const [failed, setFailed] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const first = setTimeout(async () => {
      try {
        const res = await api.get("/admin/profile");
        setProfile(res.data);
      } catch {
        // An expired login is handled in api.js, anything else is a connection problem
        setFailed(true);
      }
    }, 0);
    return () => clearTimeout(first);
  }, []);

  // Log out on the server (the token stops working) and in this browser
  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } catch (err) {
      console.error(err);
    } finally {
      clearToken();
      navigate("/admin");
    }
  };

  if (!profile) {
    return <p className="subtitle">{failed ? "Cannot load your profile. Check your connection." : "Loading your profile..."}</p>;
  }

  const isDemo = profile.role === "demo";

  return (
    <>
      <div className="profile-card">
        <div className="profile-head">
          <span className="profile-initial" aria-hidden="true">
            {profile.username.charAt(0).toUpperCase()}
          </span>
          <div>
            <h1 className="profile-name">{profile.title}</h1>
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
            <dd>{isDemo ? "Demo (view only)" : profile.title}</dd>
          </div>
          {!isDemo && (
            <>
              <div>
                <dt>Email</dt>
                <dd>{profile.email || "Not added yet"}</dd>
              </div>
              <div>
                <dt>Last login</dt>
                <dd>{formatDate(profile.lastLogin) || "This is your first login"}</dd>
              </div>
              <div>
                <dt>Password changed</dt>
                <dd>{formatDate(profile.passwordChangedAt) || "Never"}</dd>
              </div>
            </>
          )}
        </dl>
      </div>

      <div className="actions">
        <Link className="btn btn-primary" to="/dashboard">
          Go back
        </Link>
        {!isDemo && (
          <Link className="btn btn-secondary" to="/admin/change-password">
            Change password
          </Link>
        )}
        {!isDemo && (
          <Link className="btn btn-secondary" to="/admin/edit-profile">
            Edit
          </Link>
        )}
        <button className="btn btn-secondary" onClick={logout}>
          Log out
        </button>
      </div>
    </>
  );
}