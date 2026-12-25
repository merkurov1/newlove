// Instant shell while the profile's server data loads: the heart button
// must feel immediate even on the first visit, before the href is cached.
export default function HeartProfileLoading() {
  return (
    <main
      aria-busy="true"
      aria-label="Opening your Heart Profile"
      style={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        background: '#141210',
        color: 'rgba(216, 178, 106, 0.85)',
        fontSize: 28,
      }}
    >
      <span aria-hidden="true">♥</span>
    </main>
  );
}
