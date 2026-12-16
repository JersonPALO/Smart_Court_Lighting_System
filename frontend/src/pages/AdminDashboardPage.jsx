// ===== ADMIN DASHBOARD: live status, today's numbers, reset, and booking history =====
import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../api";
import StatusLight from "../components/StatusLight";
import CourtDiagram from "../components/CourtDiagram";

const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

// Words shown for each booking status (also used by the status filter)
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

// True if the date is today (in the admin's own time)
const isToday = (value) => Boolean(value) && new Date(value).toDateString() === new Date().toDateString();

// ===== "Live, updated 3 s ago" =====
// Shows the admin that the page refreshes by itself. It has its own clock,
// so only this small piece re-renders every second.
function UpdatedAgo({ at, failed }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const seconds = Math.max(0, Math.floor((now - at) / 1000));
  const text = failed ? "Connection lost" : seconds < 2 ? "Live, updated just now" : `Live, updated ${seconds} s ago`;

  return (
    <p className="updated" data-failed={failed}>
      <span className="updated-dot" aria-hidden="true" />
      {text}
    </p>
  );
}

// Bookings the admin still has to refund in PayMongo
const REFUND_STATUSES = ["refund_needed", "reset_refund_needed"];

// ===== One court's live status =====
function CourtStatus({ id, title, court, canReset, confirming, onAsk, onCancel, onConfirm }) {
  return (
    <section className="court" data-busy={court.occupied}>
      <CourtDiagram variant={id} busy={court.occupied} lit={court.lighting} label={`${title}: ${court.occupied ? "in use" : "available"}`} />
      <div className="court-body">
        <h2>{title}</h2>
        <p className="court-status">{court.occupied ? `In use by ${court.occupiedBy || "a customer"}` : "Available"}</p>
        <p className="court-note">Lighting: {court.lighting ? "On" : "Off"}</p>
        {court.occupied && <p className="court-note">Booking {court.bookingRef}</p>}

        {/* Bottom right: reset only this court */}
        {canReset && (
          <div className="court-actions">
            {confirming ? (
              <>
                {court.occupied && <p className="court-note">The customer using it will need a refund.</p>}
                <div className="court-confirm-buttons">
                  <button className="btn btn-danger" onClick={onConfirm}>
                    Yes, reset
                  </button>
                  <button className="btn btn-secondary" onClick={onCancel}>
                    Keep as is
                  </button>
                </div>
              </>
            ) : (
              <button className="btn btn-outline-danger" onClick={onAsk}>
                Reset
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export default function AdminDashboardPage() {
  const [data, setData] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(0);
  const [message, setMessage] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [confirmCourt, setConfirmCourt] = useState(null); // which court is asking "are you sure?"
  const [query, setQuery] = useState(""); // history search box
  const [statusFilter, setStatusFilter] = useState("all"); // history status filter

  // Get fresh data from the server
  const load = useCallback(async () => {
    try {
      const res = await api.get("/admin/dashboard");
      setData(res.data);
      setLastUpdated(Date.now());
      setLoadFailed(false);
    } catch {
      // An expired login is handled in api.js, anything else is a connection problem
      setLoadFailed(true);
    }
  }, []);

  // Load now, then every 3 seconds
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const id = setInterval(() => void load(), 3000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [load]);

  const history = useMemo(() => data?.history ?? [], [data]);

  // ===== TODAY'S NUMBERS (worked out from the latest 100 bookings) =====
  const stats = useMemo(() => {
    const paidToday = history.filter((item) => (item.status === "paid" || item.status === "completed") && isToday(item.paidAt));
    return {
      paidToday: paidToday.length,
      incomeToday: paidToday.reduce((sum, item) => sum + item.amount, 0),
      refunds: history.filter((item) => REFUND_STATUSES.includes(item.status)).length,
    };
  }, [history]);

  // ===== SEARCH + STATUS FILTER =====
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((item) => {
      const statusOk = statusFilter === "all" || item.status === statusFilter;
      const textOk = !q || item.bookingRef.toLowerCase().includes(q) || (item.name || "").toLowerCase().includes(q);
      return statusOk && textOk;
    });
  }, [history, query, statusFilter]);

  const filtersActive = query.trim() !== "" || statusFilter !== "all";

  // Free one court (history is kept)
  const resetCourt = async (key) => {
    try {
      const res = await api.post(`/admin/courts/${key}/reset`);
      const name = key === "covered" ? "Covered court" : "Open court";
      setMessage(res.data.refundFor ? `${name} reset. Refund booking ${res.data.refundFor}.` : `${name} is now free.`);
      setConfirmCourt(null);
      load();
    } catch {
      setMessage("Reset failed. Try again.");
    }
  };

  // The admin refunded this booking in PayMongo, so remove the notice
  const removeRefund = async (bookingRef) => {
    try {
      await api.post("/admin/refunds/clear", { bookingRef });
      setMessage(`Refund notice for ${bookingRef} removed.`);
      load();
    } catch {
      setMessage("Could not remove the notice. Try again.");
    }
  };

  if (!data) return <p className="subtitle">{loadFailed ? "Cannot load the dashboard." : "Loading dashboard..."}</p>;

  const isDemo = data.role === "demo"; // the demo account is view-only
  const courtsInUse = Number(data.courts.covered.occupied) + Number(data.courts.open.occupied);
  const needsRefund = history.filter((item) => REFUND_STATUSES.includes(item.status));

  // Extra line under each big signal light
  const courtDetail = (court) => (court.occupied ? `In use, booking ${court.bookingRef}` : "No active booking");

  return (
    <>
      <div className="page-head">
        <h1 className="title">Admin dashboard</h1>
        <UpdatedAgo at={lastUpdated} failed={loadFailed} />
      </div>

      {/* One big signal light for each court */}
      <div className="signals-large">
        <StatusLight
          size="large"
          active={data.courts.covered.occupied}
          label="Covered court signal light"
          detail={courtDetail(data.courts.covered)}
        />
        <StatusLight
          size="large"
          active={data.courts.open.occupied}
          label="Open court signal light"
          detail={courtDetail(data.courts.open)}
        />
      </div>

      {isDemo && (
        <p className="notice">
          You are using the demo account. It is view only: customer names are hidden and resetting is turned off.
        </p>
      )}

      {loadFailed && (
        <p className="notice" role="alert">
          Connection lost. Showing the last data received.
        </p>
      )}

      {needsRefund.length > 0 && (
        <div className="notice notice-alert" role="alert">
          <p>
            {needsRefund.length} booking{needsRefund.length > 1 ? "s need" : " needs"} a refund.
            Refund {needsRefund.length > 1 ? "each one" : "it"} in the PayMongo dashboard
            {isDemo ? "." : ", then remove it here."}
          </p>
          <ul style={{ listStyle: "none", margin: "10px 0 0", padding: 0 }}>
            {needsRefund.map((item) => (
              <li key={item.bookingRef} style={{ display: "flex", alignItems: "center", gap: 12, margin: "6px 0" }}>
                <span>
                  {item.bookingRef}{" "}
                  <small>({item.status === "reset_refund_needed" ? "the court was reset" : "the court was already taken"})</small>
                </span>
                {!isDemo && (
                  <button
                    className="btn btn-secondary"
                    style={{ padding: "4px 14px", minHeight: 0 }}
                    onClick={() => removeRefund(item.bookingRef)}
                    aria-label={`Remove the refund notice for ${item.bookingRef}`}
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Today's numbers */}
      <dl className="stats">
        <div>
          <dt>Courts in use</dt>
          <dd>{courtsInUse} of 2</dd>
        </div>
        <div>
          <dt>Paid bookings today</dt>
          <dd>{stats.paidToday}</dd>
        </div>
        <div>
          <dt>Income today</dt>
          <dd>{money.format(stats.incomeToday / 100)}</dd>
        </div>
        <div data-alert={stats.refunds > 0}>
          <dt>Refunds needed</dt>
          <dd>{stats.refunds}</dd>
        </div>
      </dl>

      <div className="courts courts-wide">
        {["covered", "open"].map((key) => (
          <CourtStatus
            key={key}
            id={key}
            title={key === "covered" ? "Covered court" : "Open court"}
            court={data.courts[key]}
            canReset={!isDemo}
            confirming={confirmCourt === key}
            onAsk={() => setConfirmCourt(key)}
            onCancel={() => setConfirmCourt(null)}
            onConfirm={() => resetCourt(key)}
          />
        ))}
      </div>


      {message && <p className="success-text">{message}</p>}

      <h2 className="section-title">Booking history</h2>

      {history.length === 0 ? (
        <p className="subtitle">No bookings yet. Paid bookings will appear here.</p>
      ) : (
        <>
          {/* Search and filter */}
          <div className="toolbar">
            <label className="field">
              Search
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Reference or booker name"
              />
            </label>

            <label className="field">
              Status
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All statuses</option>
                {Object.entries(STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            {filtersActive && (
              <button
                className="btn btn-secondary"
                onClick={() => {
                  setQuery("");
                  setStatusFilter("all");
                }}
              >
                Clear
              </button>
            )}
          </div>

          <p className="result-count">
            Showing {filtered.length} of {history.length} bookings
          </p>

          {filtered.length === 0 ? (
            <p className="subtitle">No bookings match your search.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Booker</th>
                    <th>Courts</th>
                    <th>Lights</th>
                    <th>Hours</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => (
                    <tr key={item.bookingRef}>
                      <td>{item.bookingRef}</td>
                      <td>{item.name || "-"}</td>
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
      )}
    </>
  );
}