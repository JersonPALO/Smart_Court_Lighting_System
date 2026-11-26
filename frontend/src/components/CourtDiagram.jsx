// ===== COURT PHOTO =====
// Shows a photo of the court, with its live state drawn on top:
//   lit      -> warm glow and a "Floodlights on" badge
//   busy     -> photo is dimmed and an "In use" tag is shown
//   selected -> amber outline while the customer has chosen this court
//   variant  -> "covered" or "open" (picks which photo to show)
//
// The photos are in  frontend/public/images/  (covered-court.jpg, open-court.jpg).
// To use different photos, replace those two files and keep the same names.
export default function CourtDiagram({ variant, busy = false, lit = false, selected = false, label }) {
  const photo = variant === "covered" ? "covered-court.jpg" : "open-court.jpg";

  return (
    <figure className="cd" data-variant={variant} data-busy={busy} data-lit={lit} data-selected={selected}>
      <img
        className="cd-photo"
        src={`${import.meta.env.BASE_URL}images/${photo}`}
        alt={label}
        width="736"
        height="552"
      />

      {/* Warm glow over the photo while the lighting is on */}
      <span className="cd-glow" aria-hidden="true" />

      {lit && <span className="cd-lights">Floodlights on</span>}
      {busy && <span className="cd-tag">In use</span>}
    </figure>
  );
}