package dev.kore.lanes.shadow

import java.nio.file.Path
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class LanesShadowTest {
    @Test
    fun `refuses a broken api address with an actionable refusal instead of a stack trace`() {
        assertThatThrownBy { parseShadowArguments(listOf("--api", "https://a b", "--token-file", "/tmp/token"), { null }) }
            .isInstanceOf(ShadowRefusal::class.java)
            .hasMessageContaining("--api")
            .hasMessageContaining("not a URL")
            .hasMessageNotContaining("URISyntaxException")
    }

    @Test
    fun `prints no differences and exits 0 when bd and the API hold equal open claims`() {
        val (exit, lines) = runShadow(listOf(ShadowClaim(11, "sbx-1"), ShadowClaim(12, "sbx-2")), listOf(ShadowClaim(11, "sbx-1"), ShadowClaim(12, "sbx-2")))
        assertThat(lines).containsExactly("no differences")
        assertThat(exit).isEqualTo(0)
    }

    @Test
    fun `prints only-in-bd for a leaf that only bd holds and exits 1`() {
        val (exit, lines) = runShadow(listOf(ShadowClaim(11, "sbx-1")), emptyList())
        assertThat(lines).containsExactly("only-in-bd 11 sbx-1")
        assertThat(exit).isEqualTo(1)
    }

    @Test
    fun `prints different-sandbox for a leaf held by different sandboxes and exits 1`() {
        val (exit, lines) = runShadow(listOf(ShadowClaim(12, "sbx-1")), listOf(ShadowClaim(12, "sbx-2")))
        assertThat(lines).containsExactly("different-sandbox 12 sbx-1 sbx-2")
        assertThat(exit).isEqualTo(1)
    }

    @Test
    fun `prints only-in-api for a leaf that only the API holds and exits 1`() {
        val (exit, lines) = runShadow(emptyList(), listOf(ShadowClaim(14, "sbx-9")))
        assertThat(lines).containsExactly("only-in-api 14 sbx-9")
        assertThat(exit).isEqualTo(1)
    }

    @Test
    fun `prints explained and exits 0 for a difference that the explained file lists`() {
        val explained = readExplainedDifferences(Path.of("/tmp/explained.txt")) { "13 moved to another sandbox by its lane lead\n" }
        val (exit, lines) = runShadow(listOf(ShadowClaim(13, "sbx-1")), listOf(ShadowClaim(13, "sbx-2")), explained)
        assertThat(lines).containsExactly("explained 13")
        assertThat(exit).isEqualTo(0)
    }

    @Test
    fun `prints one line for each difference in leaf order and exits 1 when one difference is unexplained`() {
        val (exit, lines) = runShadow(
            listOf(ShadowClaim(12, "sbx-1"), ShadowClaim(11, "sbx-1")),
            listOf(ShadowClaim(12, "sbx-2"), ShadowClaim(14, "sbx-9")),
            parseExplainedDifferences("12 a reason for leaf 12\n"),
        )
        assertThat(lines).containsExactly("only-in-bd 11 sbx-1", "explained 12", "only-in-api 14 sbx-9")
        assertThat(exit).isEqualTo(1)
    }

    @Test
    fun `writes nothing to bd when it compares claims through the real bd reader`() {
        val calls = mutableListOf<List<String>>()
        val runner = CommandRunner { args ->
            calls.add(args)
            if (args.getOrNull(1) != "list") throw AssertionError("lanes-shadow wrote to bd: ${args.joinToString(" ")}")
            CommandResult(0, """[{"id":"kore-11","assignee":"sbx-1"}]""", "")
        }
        val bd = BdCommandClaimReader(runner = runner)
        val exit = lanesShadow(bd, FakeClaimsApiClient(listOf(ShadowClaim(11, "sbx-1"))), out = {})
        assertThat(exit).isEqualTo(0)
        assertThat(calls).containsExactly(listOf("bd", "list", "--status", "in_progress", "--flat", "--brief", "--json", "--limit", "0"))
    }

    private fun runShadow(bd: List<ShadowClaim>, api: List<ShadowClaim>, explained: Map<Int, String> = emptyMap()): Pair<Int, List<String>> {
        val lines = mutableListOf<String>()
        val exit = lanesShadow(FakeBdClaimReader(bd), FakeClaimsApiClient(api), explained, lines::add)
        return exit to lines
    }
}

private class FakeBdClaimReader(private val claims: List<ShadowClaim>) : BdClaimReader {
    override fun openClaims(): List<ShadowClaim> = claims
}

private class FakeClaimsApiClient(private val claims: List<ShadowClaim>) : ClaimsApiClient {
    override fun openClaims(): List<ShadowClaim> = claims
}
