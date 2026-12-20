package dev.kore.lanes.github

import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach

class GitHubAdapterContractTest : GitHubPortContract() {
    private lateinit var stub: GitHubStub

    @BeforeEach
    fun startStub() {
        stub = GitHubStub()
    }

    @AfterEach
    fun stopStub() {
        stub.close()
    }

    override fun portHoldingIssueEleven(): GitHubPort =
        GitHubAdapter(
            baseUrl = stub.baseUrl,
            repository = "corekraft/kore",
            credential = FakeCredential.value,
            flagSource = { flagName -> flagName == "lanes-claims" },
        )
}
