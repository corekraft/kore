package dev.kore.agentruntime.sandbox

private const val STATUS = "claude auth status >/dev/null 2>&1"

class ClaudeCodeSignIn(private val sandbox: SandboxActions) : SignInPort {
    override fun hasSignedIn(id: String): Boolean = sandbox.run(id, STATUS).exitCode == 0

    override fun signOut(id: String): Unit = NoSignIn.signOut(id)
}
