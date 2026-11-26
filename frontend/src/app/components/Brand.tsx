export function Brand({ subtitle = true }: { subtitle?: boolean }) {
  return (
    <div className="brand">
      <span className="brand-mark">WC</span>
      <div>
        WEE CHIN
        {subtitle && <small>FLEET OFFICE</small>}
      </div>
    </div>
  );
}
