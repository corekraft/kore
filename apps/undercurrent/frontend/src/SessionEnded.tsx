import { SIGN_IN_ADDRESS } from './api';

export function SessionEnded() {
  return (
    <section className="session-ended" role="alert">
      <p>Your session ended. This screen shows nothing until you sign in again.</p>
      <a href={SIGN_IN_ADDRESS}>Sign in again</a>
    </section>
  );
}
