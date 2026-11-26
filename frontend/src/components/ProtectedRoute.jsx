// ===== Only lets a logged-in person see the page inside =====
//   area="admin" (default) -> needs the admin login
//   area="user"            -> needs the customer login
// A visitor who is not logged in is sent to the login page, and after logging
// in they come back to the page they wanted.
import { Navigate, useLocation } from "react-router-dom";
import { isLoggedIn, isUserLoggedIn } from "../api";

export default function ProtectedRoute({ children, area = "admin" }) {
  const location = useLocation();

  if (area === "user") {
    return isUserLoggedIn() ? children : <Navigate to="/login" replace state={{ from: location }} />;
  }
  return isLoggedIn() ? children : <Navigate to="/admin" replace />;
}