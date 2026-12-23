package dev.kore.agentruntime.sandbox

import java.util.concurrent.ConcurrentHashMap
import org.slf4j.LoggerFactory

private const val STATUS = "claude auth status >/dev/null 2>&1"
private const val SIGN_OUT = "claude auth logout >/dev/null 2>&1"

class ClaudeCodeSignIn(private val sandbox: SandboxActions) : SignInPort {
    private val log = LoggerFactory.getLogger(ClaudeCodeSignIn::class.java)
    private val signedIn = ConcurrentHashMap.newKeySet<String>()

    override fun hasSignedIn(id: String): Boolean {
        if (id in signedIn) return true
        val answered = try {
            sandbox.run(id, STATUS).exitCode == 0
        } catch (failed: RuntimeException) {
            log.warn("The agent sandbox {} did not say if a person is signed in; it counts as not signed in.", id, failed)
            false
        }
        if (answered) signedIn += id
        return answered
    }

    override fun signOut(id: String) {
        val exit = sandbox.run(id, SIGN_OUT).exitCode
        check(exit == 0) {
            "claude auth logout exited $exit in the agent sandbox $id, so it may still be signed in. " +
                "End its session in the account settings."
        }
    }
}
