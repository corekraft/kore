package dev.kore.agentruntime.sandbox

import org.junit.jupiter.api.Assertions.assertFalse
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
}
