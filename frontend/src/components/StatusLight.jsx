// ===== SIGNAL LIGHT =====
// Red   = nobody has paid yet, do not enter.
// Green = a booking is paid, the court may be used.
// This is the on-screen version of the light the prototype device will show.
//
//   size="large" -> the big version used on the admin dashboard
//                   (the green lamp pulses gently while a booking is active)
//   detail       -> optional extra line, only shown in the large version
export default function StatusLight({ active, label, size = "small", detail }) {
  const large = size === "large";

  return (
    <div className={`signal ${large ? "signal-large" : ""}`} role="status">
      <span className={`signal-lamp ${active ? "go" : "stop"}`} aria-hidden="true" />
      <div>
        <div className="signal-label">{label}</div>
        <div className="signal-text">{active ? "Paid / Ready to Enter" : "Waiting for Payment"}</div>
        {large && detail && <div className="signal-detail">{detail}</div>}
      </div>
    </div>
  );
}