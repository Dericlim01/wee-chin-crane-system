import { Icon, type IconName } from './Icon';

export type SummaryCard = {
  key: string;
  label: string;
  value: number | null;
  icon: IconName;
  /** Colour of the icon tile; the first card is always the dark featured card. */
  tone?: 'green' | 'amber' | 'red' | 'blue';
};

/**
 * Count tiles under the page header. When onSelect is given, each card is a quick filter and the
 * one matching `active` is shown as pressed.
 */
export function SummaryCards({
  label,
  cards,
  active,
  onSelect,
}: {
  label: string;
  cards: SummaryCard[];
  active?: string;
  onSelect?: (key: string) => void;
}) {
  return (
    <section className="summary-cards" aria-label={label}>
      {cards.map((card, index) => {
        const content = (
          <>
            <span className={`summary-card-icon tone-${card.tone ?? 'green'}`}>
              <Icon name={card.icon} size={28} />
            </span>
            <span className="summary-card-copy">
              <small>{card.label}</small>
              <strong>{card.value ?? '—'}</strong>
            </span>
            {onSelect && <Icon name="next" />}
          </>
        );
        const className = `summary-card${index === 0 ? ' summary-card-primary' : ''}`;
        return onSelect ? (
          <button
            key={card.key}
            type="button"
            className={className}
            aria-pressed={active === card.key}
            onClick={() => onSelect(card.key)}
          >
            {content}
          </button>
        ) : (
          <article key={card.key} className={className}>
            {content}
          </article>
        );
      })}
    </section>
  );
}
