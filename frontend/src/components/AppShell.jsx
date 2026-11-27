// ===== PAGE FRAME: header with the logo and links, then the page content =====
// Before logging in the header shows "Log in". After logging in it shows "Profile".
// (Logging out and going back are done with the buttons on the Profile page.)
import { NavLink, Link, useLocation } from "react-router-dom";
import { isUserLoggedIn } from "../api";

export default function AppShell({ children }) {
  // Reading the location makes this component refresh on every page change,
  // so the link updates right after logging in or out.
  useLocation();

  return (
    <div className="page">
      <header className="site-header">
        <Link to="/" className="brand">
          Court Lights
        </Link>
        <nav className="site-nav" aria-label="Main">
          {isUserLoggedIn() ? <NavLink to="/profile">Profile</NavLink> : <NavLink to="/login">Log in</NavLink>}
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}