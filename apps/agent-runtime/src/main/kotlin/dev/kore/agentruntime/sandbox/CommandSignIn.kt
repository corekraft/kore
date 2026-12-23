package dev.kore.agentruntime.sandbox

private const val CREDENTIAL_FILE_EXISTS = "test -f \"\${CLAUDE_CONFIG_DIR:-\$HOME/.claude}/.credentials.json\""
private const val SIGN_OUT = "timeout 60 claude auth logout >/dev/null 2>&1"
private const val END_IT = "End its session in the account settings."

class SandboxSignInFailed(message: String) : IllegalStateException(message)

fun signInFor(cluster: SandboxCluster): SignInPort {
    val actions = (cluster as? SandboxActions)?.takeIf { cluster.keepsRecords } ?: return NoSignIn
    return CommandSignIn(cluster, actions)
}

class CommandSignIn(private val cluster: SandboxCluster, private val actions: SandboxActions) : SignInPort {
    override fun hasSignedIn(id: String): Boolean = when (val exit = exitOf(id, CREDENTIAL_FILE_EXISTS)) {
        0 -> true
        1 -> false
        else -> throw SandboxSignInFailed(
            "The check for a sign-in in the agent sandbox $id ended with exit code $exit. $END_IT",
        )
    }

    override fun signOut(id: String) {
        if (!hasSignedIn(id)) return
        val exit = exitOf(id, SIGN_OUT)
        if (exit != 0) {
            throw SandboxSignInFailed("The sign-out in the agent sandbox $id ended with exit code $exit. $END_IT")
        }
        if (hasSignedIn(id)) {
            throw SandboxSignInFailed(
                "The sign-out in the agent sandbox $id ran, and the credential file is still there. $END_IT",
            )
        }
    }

    private fun exitOf(id: String, command: String): Int {
        if (cluster.fault(id) != null) {
            throw SandboxSignInFailed("The agent sandbox $id does not run, so nothing is sent to it. $END_IT")
        }
        return actions.run(id, command).exitCode
    }
}
