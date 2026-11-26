import { DocumentIcon } from './DocumentIcon';
import { DocumentHeroArt } from './DocumentHeroArt';

export function DocumentRegisterHero() {
  return (
    <div className="document-register-hero">
      <span className="document-hero-icon">
        <DocumentIcon name="document" />
      </span>
      <div className="document-hero-heading">
        <span className="eyebrow">WEE CHIN / COMPANY OPERATIONS</span>
        <h1>Documents</h1>
        <p>Current documents, missing records, and expiry dates.</p>
      </div>
      <DocumentHeroArt />
    </div>
  );
}
