// ===== HOME PAGE: customers see the courts, pick one, and pay with GCash =====
import { useEffect, useMemo, useState } from "react";
import api from "../api";
import StatusLight from "../components/StatusLight";
import CourtDiagram from "../components/CourtDiagram";
import { formatClock, useCountdown } from "../utils/countdown";

// ===== CONSTANTS =====
const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

// Used only until the server answers. The real prices come from the server.
const FALLBACK_RATES = { coveredCourt: 50000, openCourt: 40000, coveredLight: 10000, openLight: 8000 };
const EMPTY_COURT = { occupied: false, lighting: false, remainingMinutes: 0, remainingSeconds: 0 };

// Quick choices for the duration (anything longer uses the "More" menu)
const QUICK_HOURS = [1, 2, 3, 4];

// ===== ONE COURT (drawing + checkboxes) =====
function CourtPanel({ id, title, note, court, booked, lighted, onBook, onLight, rate, lightRate }) {
  const busy = court.occupied;
  const secondsLeft = useCountdown(court.remainingSeconds);

  return (
    <section className="court" data-busy={busy}>
      <CourtDiagram
        variant={id}
        busy={busy}
        lit={court.lighting}
        selected={booked && !busy}
        label={`${title}: ${busy ? "in use" : "available"}`}
      />

      <div className="court-body">
        <h2>{title}</h2>
        <p className="court-note">{note}</p>
        <p className="court-status">
          {busy ? `In use, ${formatClock(secondsLeft)} left` : "Available now"}
        </p>

        <label className="check">
          <input type="checkbox" checked={booked && !busy} onChange={(e) => onBook(e.target.checked)} disabled={busy} />
          <span>
            Book this court <em>{money.format(rate / 100)} per hour</em>
          </span>
        </label>

        {/* Lighting can only be added once the court itself is selected */}
        <label className="check">
          <input
            type="checkbox"
            checked={lighted && booked && !busy}
            onChange={(e) => onLight(e.target.checked)}
            disabled={busy || !booked}
          />
          <span>
            Add floodlights <em>{money.format(lightRate / 100)} per hour</em>
          </span>
        </label>
      </div>
    </section>
  );
}

export default function HomePage() {
  // ===== STATE =====
  const [courts, setCourts] = useState({ covered: EMPTY_COURT, open: EMPTY_COURT });
  const [rates, setRates] = useState(FALLBACK_RATES);
  const [holdMinutes, setHoldMinutes] = useState(15);
  const [loadFailed, setLoadFailed] = useState(false);

  const [form, setForm] = useState({
    name: "",
    durationHours: 1,
    bookCovered: false,
    bookOpen: false,
    lightCovered: false,
    lightOpen: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [showMore, setShowMore] = useState(false); // shows the 5-24 hour menu

  const update = (changes) => setForm((prev) => ({ ...prev, ...changes }));

  // ===== LOAD COURT STATUS =====
  // Get the latest status now, then again every 5 seconds (paused while the tab is hidden).
  useEffect(() => {
    const fetchState = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const res = await api.get("/public/state");
        setCourts(res.data.courts);
        setRates(res.data.rates);
        setHoldMinutes(res.data.holdMinutes);
        setLoadFailed(false);
      } catch {
        setLoadFailed(true);
      }
    };

    fetchState();
    const id = setInterval(fetchState, 5000);
    return () => clearInterval(id);
  }, []);

  // This page is only shown after logging in, so fill in the name from the profile
  // (the customer can still change it).
  useEffect(() => {
    api
      .get("/me")
      .then((res) => setForm((prev) => (prev.name ? prev : { ...prev, name: res.data.name })))
      .catch(() => {});
  }, []);

  // A court that became occupied while the customer was choosing cannot stay selected
  const coveredChosen = form.bookCovered && !courts.covered.occupied;
  const openChosen = form.bookOpen && !courts.open.occupied;
  const lightCoveredChosen = coveredChosen && form.lightCovered;
  const lightOpenChosen = openChosen && form.lightOpen;

  // ===== PRICE BREAKDOWN =====
  // This is only a preview. The server calculates the real price again.
  const { lines, total } = useMemo(() => {
    const h = Number(form.durationHours);
    const items = [];
    if (coveredChosen) items.push({ label: "Covered court", amount: rates.coveredCourt * h });
    if (lightCoveredChosen) items.push({ label: "Covered court lights", amount: rates.coveredLight * h });
    if (openChosen) items.push({ label: "Open court", amount: rates.openCourt * h });
    if (lightOpenChosen) items.push({ label: "Open court lights", amount: rates.openLight * h });
    return { lines: items, total: items.reduce((sum, item) => sum + item.amount, 0) };
  }, [form.durationHours, coveredChosen, openChosen, lightCoveredChosen, lightOpenChosen, rates]);

  // Tells the customer why the Pay button is not ready yet
  let payHint = "";
  if (lines.length === 0) payHint = "Pick a court to continue.";
  else if (form.name.trim().length < 2) payHint = "Enter your name to continue.";

  // ===== SUBMIT: create the booking, then go to the PayMongo page =====
  const handleBooking = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError("");

    if (form.name.trim().length < 2) return setError("Enter your name.");
    if (!coveredChosen && !openChosen) return setError("Select at least one court.");

    setSubmitting(true);
    try {
      const res = await api.post("/bookings/create", {
        name: form.name,
        durationHours: form.durationHours,
        bookCovered: coveredChosen,
        bookOpen: openChosen,
        lightCovered: lightCoveredChosen,
        lightOpen: lightOpenChosen,
      });

      // Only follow the link if it really points to PayMongo
      const url = new URL(res.data.paymentUrl);
      if (!url.hostname.endsWith("paymongo.com")) throw new Error("Unexpected payment address.");
      window.location.assign(url.href);
    } catch (err) {
      setSubmitting(false);
      setError(err?.response?.data?.message || "Could not open the payment page. Please try again.");
    }
  };

  // ===== PAGE =====
  return (
    <>
      <h1 className="title">Book the court, add the lights.</h1>
      <p className="subtitle">Choose one or both courts, switch on floodlights if you need them, and pay with GCash.</p>

      {/* One signal light for each court */}
      <div className="signals">
        <StatusLight active={courts.covered.occupied} label="Covered court signal light" />
        <StatusLight active={courts.open.occupied} label="Open court signal light" />
      </div>

      {loadFailed && (
        <p className="notice" role="alert">
          Cannot reach the server. Court status may be out of date.
        </p>
      )}

      <div className="layout">
        <div className="courts">
          <CourtPanel
            id="covered"
            title="Covered court"
            note="Roofed, so you can play in rain or at night."
            court={courts.covered}
            booked={form.bookCovered}
            lighted={form.lightCovered}
            onBook={(checked) => update({ bookCovered: checked, lightCovered: checked ? form.lightCovered : false })}
            onLight={(checked) => update({ lightCovered: checked })}
            rate={rates.coveredCourt}
            lightRate={rates.coveredLight}
          />
          <CourtPanel
            id="open"
            title="Open court"
            note="Outdoors. Lights are only needed after dark."
            court={courts.open}
            booked={form.bookOpen}
            lighted={form.lightOpen}
            onBook={(checked) => update({ bookOpen: checked, lightOpen: checked ? form.lightOpen : false })}
            onLight={(checked) => update({ lightOpen: checked })}
            rate={rates.openCourt}
            lightRate={rates.openLight}
          />
        </div>

        <form className="ticket" onSubmit={handleBooking} noValidate>
          <h2>Your booking</h2>

          <label className="field">
            Name of booker
            <input
              type="text"
              value={form.name}
              onChange={(e) => update({ name: e.target.value })}
              placeholder="Full name"
              maxLength={60}
              autoComplete="name"
            />
          </label>
          <p className="fine-print">This booking will be saved to your profile.</p>

          <fieldset className="field">
            <legend>How long</legend>
            <div className="chips">
              {QUICK_HOURS.map((hour) => (
                <button
                  key={hour}
                  type="button"
                  className="chip"
                  aria-pressed={form.durationHours === hour && !showMore}
                  onClick={() => {
                    setShowMore(false);
                    update({ durationHours: hour });
                  }}
                >
                  {hour} h
                </button>
              ))}
              <button
                type="button"
                className="chip"
                aria-pressed={showMore || form.durationHours > 4}
                onClick={() => {
                  setShowMore(true);
                  if (form.durationHours <= 4) update({ durationHours: 5 });
                }}
              >
                More
              </button>
            </div>

            {(showMore || form.durationHours > 4) && (
              <select
                aria-label="Hours"
                value={form.durationHours}
                onChange={(e) => update({ durationHours: Number(e.target.value) })}
              >
                {Array.from({ length: 20 }, (_, i) => i + 5).map((hour) => (
                  <option key={hour} value={hour}>
                    {hour} hours
                  </option>
                ))}
              </select>
            )}
          </fieldset>

          <dl className="lines">
            {lines.length === 0 ? (
              <p className="lines-empty">Select a court to see the price.</p>
            ) : (
              lines.map((item) => (
                <div key={item.label}>
                  <dt>{item.label}</dt>
                  <dd>{money.format(item.amount / 100)}</dd>
                </div>
              ))
            )}
          </dl>

          <div className="total">
            <span>Total</span>
            <strong>{money.format(total / 100)}</strong>
          </div>

          <button className="btn btn-primary" disabled={submitting || total === 0}>
            {submitting ? "Opening GCash..." : "Pay with GCash"}
          </button>

          {payHint && <p className="hint">{payHint}</p>}

          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}

          <p className="fine-print">
            Your court is held for {holdMinutes} minutes while you pay. Your time starts once the payment is confirmed.
          </p>
        </form>
      </div>
    </>
  );
}