export default function CalendarPage() {
  return (
    <>
      <section className="page-intro" aria-labelledby="calendar-title">
        <p className="eyebrow">YOUR PERSONAL HEALTH JOURNAL</p>
        <h1 id="calendar-title">A clearer picture, one day at a time.</h1>
        <p className="intro-copy">
          Beagle will make it simple to notice your daily patterns, at your own
          pace.
        </p>
      </section>

      <section className="calendar-placeholder" aria-label="Calendar status">
        <div className="placeholder-icon" aria-hidden="true">
          <svg viewBox="0 0 48 48" fill="none">
            <rect x="7" y="10" width="34" height="31" rx="5" />
            <path d="M15 6v9m18-9v9M7 19h34" />
            <path d="m18 29 4 4 9-9" />
          </svg>
        </div>
        <p className="eyebrow">A FRESH START</p>
        <h2>Your calendar is ready</h2>
        <p>
          The calendar and private, encrypted record keeping are being built in
          small, tested steps. No health observations are stored in this
          foundation release.
        </p>
        <span className="phase-label">Engineering foundation</span>
      </section>
    </>
  )
}
