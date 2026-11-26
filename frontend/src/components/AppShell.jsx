// ===== PAGE FRAME: header with the logo and links, then the page content =====
// Before logging in the header shows "Log in". After logging in it shows
// "Book a court", "Profile" and "Log out".
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import api, { clearUserToken, isUserLoggedIn } from "../api";

export default function AppShell({ children }) {
  // Reading the location makes this component refresh on every page change,
  // so the links update right after logging in or out.
  useLocation();
  const navigate = useNavigate();
  const loggedIn = isUserLoggedIn();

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

  return (
    <div className="page">
      <header className="site-header">
        <Link to="/" className="brand">
          Court Lights
        </Link>
        <nav className="site-nav" aria-label="Main">
          {loggedIn ? (
            <>
              <NavLink to="/" end>
                Book a court
              </NavLink>
              <NavLink to="/profile">Profile</NavLink>
              <button type="button" className="nav-button" onClick={logout}>
                Log out
              </button>
            </>
          ) : (
            <NavLink to="/login">Log in</NavLink>
          )}
          <NavLink to="/admin">Admin</NavLink>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}