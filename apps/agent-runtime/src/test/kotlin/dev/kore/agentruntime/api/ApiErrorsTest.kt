package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.ARCHIVE_FAILED
import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class ApiErrorsTest {
    @Test
    fun `a call that the cluster did not do is logged with no output`(output: CapturedOutput) {
        ApiErrors().actionFailed(SandboxActionFailed("no answer: made-up-value", withoutOutput = "no answer"))

        assertTrue("The sandbox cluster did not do a call" in output.out, output.out)
        assertFalse("made-up-value" in output.out, output.out)
    }

    @Test
    fun `an archive that is not confirmed answers with the id and the cause that the service gives`() {
        val answer = ApiErrors().archiveNotConfirmed(ArchiveNotConfirmed("sbx-1", ARCHIVE_FAILED))

        val message = checkNotNull(answer.body).message.orEmpty()
        assertTrue("archive not confirmed for sbx-1, because the archive store did not confirm it" in message, message)
    }
}
