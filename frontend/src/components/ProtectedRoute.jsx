// ===== Only lets a logged-in person see the page inside =====
//   area="admin" (default) -> needs the admin login
//   area="user"            -> needs the customer login
import { Navigate } from "react-router-dom";
import { isLoggedIn, isUserLoggedIn } from "../api";

export default function ProtectedRoute({ children, area = "admin" }) {
  if (area === "user") {
    return isUserLoggedIn() ? children : <Navigate to="/login" replace />;
  }
  return isLoggedIn() ? children : <Navigate to="/admin" replace />;
}