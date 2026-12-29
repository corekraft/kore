export function SignOut({ failed, onSignOut }: { readonly failed: boolean; readonly onSignOut: () => void }) {
  return (
    <div className="sign-out">
      <button type="button" onClick={onSignOut}>
        Sign out
      </button>
      <p>Signing out also ends your sign-in for the other platform apps.</p>
      {failed ? <p role="alert">Sign-out did not happen. Reload the page and try again.</p> : null}
    </div>
  );
}
