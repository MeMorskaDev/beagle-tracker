import { calculateMonthlySummary } from '../../domain/summary'
import type { Observation } from '../../domain/types'
import type { YearMonth } from '../../domain/dates'

export default function MonthlySummary({
  observations,
  year,
  month,
}: YearMonth & { observations: readonly Observation[] }) {
  const summary = calculateMonthlySummary(observations, year, month)
  return (
    <details className="monthly-summary">
      <summary>Monthly summary</summary>
      <dl className="summary-counts">
        <div>
          <dt>Good periods</dt>
          <dd>{summary.good}</dd>
        </div>
        <div>
          <dt>Symptom periods</dt>
          <dd>{summary.symptoms}</dd>
        </div>
        <div>
          <dt>Unrecorded periods</dt>
          <dd>{summary.unrecorded}</dd>
        </div>
      </dl>
      <p className="settings-help">
        Morning and Evening count separately. Unrecorded means no status,
        including note-only periods and future dates in this month.
      </p>
      <h3>Tag frequency</h3>
      {summary.tags.length ? (
        <ul className="summary-tags">
          {summary.tags.map((tag) => (
            <li key={tag.id}>
              {tag.variants.map((variant, index) => (
                <span key={`${variant.code}:${variant.name}:${variant.colour}`}>
                  {index > 0 && ' / '}
                  <span
                    className="tag-swatch summary-swatch"
                    style={{ backgroundColor: variant.colour }}
                    aria-hidden="true"
                  />
                  {variant.code}: {variant.name}
                </span>
              ))}
              : <strong>{tag.count}</strong>
              {tag.variants.length > 1 && (
                <span> (historical label/colour variations retained)</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>No symptom tags recorded.</p>
      )}
    </details>
  )
}
