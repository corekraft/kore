package dev.kore.lanes.github

import dev.kore.lanes.credentials.CredentialSource
import dev.kore.lanes.credentials.chartVariableName
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn

class GitHubPortSelector(
    private val flags: FlagSource,
    private val credentials: CredentialSource,
    private val log: (String) -> Unit,
    private val adapterFor: (credential: String) -> GitHubPort,
    private val anonymousAdapter: () -> GitHubPort,
) {
    fun select(): GitHubPort {
        if (!isOn(CLAIMS_FLAG, flags)) return FakeGitHubPort()
        val credential = credentials.read(REFERENCE)
        if (credential == null) {
            log(
                "The GitHub credential $REFERENCE is absent, so every GitHub call is refused except the read of the open leaves, which reads with no credential. Set ${chartVariableName(REFERENCE)} or lanes.github.credential-file, then restart the service."
            )
            return CredentialAbsentGitHubPort(REFERENCE, chartVariableName(REFERENCE), anonymousAdapter())
        }
        return adapterFor(credential)
    }

    companion object {
        const val REFERENCE = "lanes-github"
        const val CLAIMS_FLAG = "lanes-claims"
    }
}
