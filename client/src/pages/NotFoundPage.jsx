/**
 * MOVEX — 404 Not Found Page
 */

import { Link } from 'react-router-dom';

function NotFoundPage() {
  return (
    <div
      id="not-found-page"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 'calc(100vh - 128px)',
        textAlign: 'center',
        padding: '3rem 1.5rem',
      }}
    >
      <p
        style={{
          fontSize: '6rem',
          fontWeight: '900',
          fontFamily: 'var(--font-heading)',
          lineHeight: 1,
          marginBottom: '1rem',
        }}
        className="text-gradient"
      >
        404
      </p>
      <h1
        style={{
          fontFamily: 'var(--font-heading)',
          fontSize: '1.75rem',
          fontWeight: '700',
          marginBottom: '0.75rem',
        }}
      >
        Page Not Found
      </h1>
      <p
        style={{
          color: 'var(--color-text-muted)',
          marginBottom: '2rem',
          maxWidth: '380px',
        }}
      >
        The page you're looking for doesn't exist or hasn't been built yet.
        MOVEX is under active development — check back soon.
      </p>
      <Link to="/" id="not-found-home-btn" className="btn-primary">
        ← Back to Home
      </Link>
    </div>
  );
}

export default NotFoundPage;
