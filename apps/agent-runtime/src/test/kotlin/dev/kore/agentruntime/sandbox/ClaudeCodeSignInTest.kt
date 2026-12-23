package dev.kore.agentruntime.sandbox

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

private class ClaudeCodeSandbox : SandboxActions {
    var signedIn = false
    var down: RuntimeException? = null
    var signOutExit = 0
    val commands = mutableListOf<Pair<String, String>>()

    override fun suspend(id: String) = error("The sign-in path never suspends an agent sandbox.")

    override fun resume(id: String) = error("The sign-in path never resumes an agent sandbox.")

    override fun run(id: String, command: String): CommandResult {
        down?.let { throw it }
        commands += id to command
        val exit = when (command) {
            "claude auth status >/dev/null 2>&1" -> if (signedIn) 0 else 1
            "claude auth logout >/dev/null 2>&1" -> signOutExit.also { if (it == 0) signedIn = false }
            else -> 127
        }
        return CommandResult("", "", exit)
    }
}

class ClaudeCodeSignInTest {
    private val sandbox = ClaudeCodeSandbox()
    private val signIns: SignInPort = ClaudeCodeSignIn(sandbox)

    @Test
    fun `answers true only after a person signed in to the sandbox`() {
        assertFalse(signIns.hasSignedIn("7"))

        sandbox.signedIn = true

        assertTrue(signIns.hasSignedIn("7"))
    }

    @Test
    fun `a sandbox that does not answer counts as not signed in, and the question does not throw`() {
        sandbox.signedIn = true
        sandbox.down = SandboxActionFailed("the router did not answer")

        assertFalse(signIns.hasSignedIn("7"))
    }

    @Test
    fun `once a person signed in, the answer stays true when the sandbox stops answering`() {
        sandbox.signedIn = true
        signIns.hasSignedIn("7")
        sandbox.down = SandboxActionFailed("the router did not answer")

        assertTrue(signIns.hasSignedIn("7"))
        assertFalse(signIns.hasSignedIn("8"))
    }

    @Test
    fun `the sign-out runs the sign-out of Claude Code in that sandbox, and a second sign-out succeeds too`() {
        sandbox.signedIn = true

        signIns.signOut("7")
        signIns.signOut("7")

        assertFalse(sandbox.signedIn)
        assertEquals(List(2) { "7" to "claude auth logout >/dev/null 2>&1" }, sandbox.commands)
    }

    @Test
    fun `a sign-out that fails throws and says what to do`() {
        sandbox.signOutExit = 1

        val failed = assertThrows(IllegalStateException::class.java) { signIns.signOut("7") }

        assertEquals(
            "claude auth logout exited 1 in the agent sandbox 7, so it may still be signed in. " +
                "End its session in the account settings.",
            failed.message,
        )
    }
}
