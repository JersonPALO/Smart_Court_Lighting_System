// ===== PAGE FRAME: header with the logo and links, then the page content =====
// Before logging in the header shows "Log in". After logging in it shows "Profile".
// (Logging out and going back are done with the buttons on the Profile page.)
import { NavLink, Link, useLocation } from "react-router-dom";
import { isLoggedIn, isUserLoggedIn } from "../api";

// Small person icon shown next to the Profile / Log in link.
// It is a drawing (SVG) that takes the color of the text around it.
function UserIcon() {
  return (
    <svg
      className="nav-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
    </svg>
  );
}

export default function AppShell({ children }) {
  // Reading the location makes this component refresh on every page change,
  // so the link updates right after logging in or out.
  const { pathname } = useLocation();
  // On the admin pages the link goes to the admin's profile
  const onAdminPage = pathname === "/dashboard" || pathname.startsWith("/admin/");

  return (
    <div className="page">
      <header className="site-header">
        <Link to="/" className="brand">
          Court Rental
        </Link>
        <nav className="site-nav" aria-label="Main">
          {onAdminPage && isLoggedIn() ? (
            <NavLink to="/admin/profile">
              <UserIcon />
              Profile
            </NavLink>
          ) : isUserLoggedIn() ? (
            <NavLink to="/profile">
              <UserIcon />
              Profile
            </NavLink>
          ) : (
            <NavLink to="/login">
              <UserIcon />
              Log in
            </NavLink>
          )}
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}