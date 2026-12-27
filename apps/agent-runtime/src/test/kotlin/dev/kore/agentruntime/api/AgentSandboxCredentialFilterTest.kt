package dev.kore.agentruntime.api

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.sandbox.FakeArchivePort
import dev.kore.agentruntime.sandbox.FakeCredentialFilter
import dev.kore.agentruntime.sandbox.NoArchiveAdapter
import dev.kore.agentruntime.sandbox.NoFilter
import dev.kore.agentruntime.sandbox.ResultsPort
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private const val FILTER_FLAG = "agent-runtime.credential-filter"

private const val REFUSAL =
    "blocked: a marked agent sandbox would keep its records unfiltered, because an archive or results adapter is set " +
        "and the flag agent-runtime.credential-filter is off for this suborg. " +
        "Ask the owner of agent-runtime to turn the flag on, then send the start again."

private const val NO_FILTER =
    "blocked: a marked agent sandbox would keep its records unmasked, because an archive or results adapter is set " +
        "and this service has no credential filter. No flag opens this start. " +
        "Ask the owner of agent-runtime to change the service, then send the start again."

private val apiOnly = FlagSource { flag, _ -> flag == SANDBOX_API }

private val apiAndFilter = FlagSource { flag, _ -> flag == SANDBOX_API || flag == FILTER_FLAG }

private val markedBody =
    """{"suborg":"factory","lane":"a6","product":"agent-runtime","idea":"sandboxes","holder":"session-1","live":false,"signIn":true}"""

class AgentSandboxCredentialFilterTest {
    @Test
    fun `a marked start with an archive adapter set and the credential filter off answers 422 and creates nothing`() {
        withApi(flags = apiOnly, archive = FakeArchivePort()) {
            start(markedBody).refuses(422, "ACTION_NOT_AVAILABLE", REFUSAL)

            assertTrue(service.list("factory").isEmpty())
        }
    }

    @Test
    fun `a marked start with a results adapter set and the credential filter off answers 422 and creates nothing`() {
        withApi(flags = apiOnly, archive = NoArchiveAdapter, results = ResultsPort { false }) {
            start(markedBody).refuses(422, "ACTION_NOT_AVAILABLE", REFUSAL)

            assertTrue(service.list("factory").isEmpty())
        }
    }

    @Test
    fun `a marked start with an archive adapter set and the credential filter on starts a marked agent sandbox`() {
        withApi(flags = apiAndFilter, archive = FakeArchivePort(), credentialFilter = FakeCredentialFilter) {
            start(markedBody)
                .andExpect(status().isCreated)
                .andExpect(jsonPath("$.signIn").value(true))
        }
    }

    @Test
    fun `a marked start with an archive adapter set and the flag on, and no credential filter wired, answers 422 and creates nothing`() {
        withApi(flags = apiAndFilter, archive = FakeArchivePort(), credentialFilter = NoFilter) {
            start(markedBody).refuses(422, "ACTION_NOT_AVAILABLE", NO_FILTER)

            assertTrue(service.list("factory").isEmpty())
        }
    }

    @Test
    fun `a marked start with no adapter set starts with the credential filter off`() {
        withApi(flags = apiOnly, archive = NoArchiveAdapter) {
            start(markedBody).andExpect(status().isCreated)
        }
    }

    @Test
    fun `an unmarked start with an archive adapter set and the credential filter off still starts`() {
        withApi(flags = apiOnly, archive = FakeArchivePort()) {
            start().andExpect(status().isCreated)
        }
    }
}
