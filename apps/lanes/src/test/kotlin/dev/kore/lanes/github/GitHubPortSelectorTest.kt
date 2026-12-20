package dev.kore.lanes.github

import dev.kore.lanes.credentials.CredentialSource
import dev.kore.lanes.flags.FlagSource
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GitHubPortSelectorTest {
    private val credential = FakeCredential.value
    private val flagOn: FlagSource = { flagName -> flagName == "lanes-claims" }
    private val flagOff: FlagSource = { false }

    private class RecordingCredentialSource(private val value: String?) : CredentialSource {
        val references = mutableListOf<String>()

        override fun read(reference: String): String? {
            references += reference
            return value
        }
    }

    private class Harness(flags: FlagSource, credentials: CredentialSource) {
        val logLines = mutableListOf<String>()
        val adaptersBuiltWith = mutableListOf<String>()

        val selector =
            GitHubPortSelector(
                flags = flags,
                credentials = credentials,
                log = logLines::add,
                adapterFor = { credential ->
                    adaptersBuiltWith += credential
                    GitHubAdapter("http://unused.invalid", "corekraft/kore", credential, flags)
                },
            )
    }

    @Test
    fun `uses the real GitHub adapter with the credential when the flag is on and the credential is present`() {
        val harness = Harness(flagOn, RecordingCredentialSource(credential))

        val port = harness.selector.select()

        assertThat(port).isInstanceOf(GitHubAdapter::class.java)
        assertThat(harness.adaptersBuiltWith).containsExactly(credential)
    }

    @Test
    fun `uses the fake GitHub port and logs one line when the flag is on and the credential is absent`() {
        val harness = Harness(flagOn, RecordingCredentialSource(null))

        val port = harness.selector.select()

        assertThat(port).isInstanceOf(FakeGitHubPort::class.java)
        assertThat(harness.adaptersBuiltWith).isEmpty()
        assertThat(harness.logLines).hasSize(1)
        assertThat(harness.logLines.single())
            .contains("lanes-github")
            .contains("LANES_GITHUB")
            .doesNotContain(credential)
    }

    @Test
    fun `with the flag off, uses the fake port, reads no credential and logs nothing`() {
        val source = RecordingCredentialSource(credential)
        val harness = Harness(flagOff, source)

        val port = harness.selector.select()

        assertThat(port).isInstanceOf(FakeGitHubPort::class.java)
        assertThat(source.references).isEmpty()
        assertThat(harness.adaptersBuiltWith).isEmpty()
        assertThat(harness.logLines).isEmpty()
    }
}
