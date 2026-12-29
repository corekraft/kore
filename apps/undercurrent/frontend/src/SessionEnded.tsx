import { SIGN_IN_ADDRESS } from './api';

export function SessionEnded({ message }: { readonly message: string }) {
  return (
    <section className="session-ended" role="alert">
      <p>{message}</p>
      <a href={SIGN_IN_ADDRESS}>Sign in again</a>
    </section>
  );
}
