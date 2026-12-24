import { useState } from 'react';
import { signInWithGoogle } from '../firebase';
import { LandingPage } from './LandingPage';

export function SignInScreen() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setError('La fenêtre de connexion a été fermée avant la fin.');
      } else {
        setError('Impossible de se connecter avec Google. Veuillez réessayer.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <LandingPage
      isAuthenticated={false}
      loading={loading}
      error={error}
      onEnterApp={handleSignIn}
    />
  );
}
