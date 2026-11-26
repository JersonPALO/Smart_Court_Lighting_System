// ===== PAGE FRAME: header with the logo and links, then the page content =====
import { NavLink, Link, useLocation } from "react-router-dom";
import { isUserLoggedIn } from "../api";

export default function AppShell({ children }) {
  // Reading the location makes this component refresh on every page change,
  // so the "Log in / Profile" link updates right after logging in or out.
  useLocation();

  return (
    <div className="page">
      <header className="site-header">
        <Link to="/" className="brand">
          Court Lights
        </Link>
        <nav className="site-nav" aria-label="Main">
          <NavLink to="/" end>
            Book a court
          </NavLink>
          {isUserLoggedIn() ? <NavLink to="/profile">Profile</NavLink> : <NavLink to="/login">Log in</NavLink>}
          <NavLink to="/admin">Admin</NavLink>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}