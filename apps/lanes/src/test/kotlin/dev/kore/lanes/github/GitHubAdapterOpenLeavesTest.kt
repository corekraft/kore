package dev.kore.lanes.github

import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach

class GitHubAdapterOpenLeavesTest : GitHubPortOpenLeavesContract() {
    private lateinit var stub: GitHubTestServer

    @BeforeEach
    fun startStub() {
        stub = GitHubStubForOpenLeaves()
    }

    @AfterEach
    fun stopStub() {
        stub.close()
    }

    override fun portForListingOpenLeaves(): GitHubPort =
        GitHubAdapter(
            baseUrl = stub.baseUrl,
            repository = "corekraft/kore",
            credential = FakeCredential.value,
            flagSource = { flagName -> flagName == "lanes-claims" },
        )
}
