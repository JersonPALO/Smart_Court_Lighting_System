// ===== PAGE FRAME: header with the logo and links, then the page content =====
import { NavLink, Link } from "react-router-dom";

export default function AppShell({ children }) {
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
          <NavLink to="/admin">Admin</NavLink>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}
