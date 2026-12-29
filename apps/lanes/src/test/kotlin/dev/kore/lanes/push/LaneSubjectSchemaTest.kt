package dev.kore.lanes.push

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.Arguments
import org.junit.jupiter.params.provider.MethodSource

class LaneSubjectSchemaTest {
    private val body = sampleSubject().toJson()

    @Test
    fun `accepts a body with spend and currency both null`() {
        assertThat(LaneSubjectSchemaCheck.problems(sampleSubject().toJson())).isEmpty()
    }

    @Test
    fun `refuses a body with a field the schema does not list, and names the field`() {
        val problems = LaneSubjectSchemaCheck.problems(body.replace("\"kind\":\"lane\"", "\"kind\":\"lane\",\"colour\":\"red\""))

        assertThat(problems).containsExactly("\$ has the field colour, which the schema does not list.")
    }

    @Test
    fun `refuses a body larger than the 16384 byte limit of the schema, and names the limit`() {
        val problems = LaneSubjectSchemaCheck.problems(body + " ".repeat(16384))

        assertThat(problems).containsExactly("\$ is larger than the schema's limit of 16384 bytes.")
    }

    @Test
    fun `refuses a link that is not an issue or pull request under corekraft`() {
        val problems = LaneSubjectSchemaCheck.problems(body.replace("github.com/corekraft/kore", "example.com/kore"))

        assertThat(problems).contains("\$.requests[0].link does not match the pattern of the schema.")
    }

    @Test
    fun `accepts a link of 80 characters, the longest link the schema allows`() {
        val link = "https://github.com/corekraft/kore/issues/" + "1".repeat(39)
        assertThat(link).hasSize(80)

        val problems = LaneSubjectSchemaCheck.problems(body.replace("https://github.com/corekraft/kore/issues/8291", link))

        assertThat(problems).isEmpty()
    }

    @Test
    fun `refuses a link of 81 characters, one longer than the schema allows`() {
        val link = "https://github.com/corekraft/kore/issues/" + "1".repeat(40)
        assertThat(link).hasSize(81)

        val problems = LaneSubjectSchemaCheck.problems(body.replace("https://github.com/corekraft/kore/issues/8291", link))

        assertThat(problems).containsExactly("\$.requests[0].link is longer than the schema allows.")
    }

    @Test
    fun `refuses a sign outside the four the schema lists`() {
        val problems = LaneSubjectSchemaCheck.problems(body.replace("\"sign\":\"ok\"", "\"sign\":\"on time\""))

        assertThat(problems).contains("\$.requests[0].sign is not one of the values the schema allows.")
    }

    @ParameterizedTest
    @MethodSource("fakeSecretMarkers")
    fun `refuses a title that holds a token marker, a key marker, a home path or an email address`(marker: String) {
        val problems = LaneSubjectSchemaCheck.problems(body.replace("Show the age of the full run", "before $marker after"))

        assertThat(problems).contains("\$.requests[0].title does not match the pattern of the schema.")
    }

    private val withLists =
        sampleSubject().copy(
            fieldsReadAt = "2026-12-23T11:50:00Z",
            currentWork = LaneList(total = 1, items = listOf(LaneItem("Show the age of the full run", LINK))),
            blockers =
                LaneList(
                    total = 1,
                    items = listOf(LaneBlocker("Wait for the token", LINK, "https://github.com/corekraft/kore/issues/8000", "undercurrent")),
                ),
            asks = LaneList(total = 1, items = listOf(LaneItem("Approve the schema", LINK))),
            pullRequests = LaneList(total = 1, items = listOf(LaneItem("Add the four lists", LINK))),
        )

    @Test
    fun `accepts a body with the four lists and fieldsReadAt`() {
        assertThat(LaneSubjectSchemaCheck.problems(withLists.toJson())).isEmpty()
    }

    @Test
    fun `accepts a list with a total of 0 and no items, which reads as none`() {
        val problems = LaneSubjectSchemaCheck.problems(withLists.copy(asks = LaneList(total = 0, items = emptyList())).toJson())

        assertThat(problems).isEmpty()
    }

    @ParameterizedTest
    @MethodSource("oneListWithoutTime")
    fun `refuses a list that is present with no fieldsReadAt, and names the field and the list`(list: String, subject: LaneSubject) {
        val problems = LaneSubjectSchemaCheck.problems(subject.toJson())

        assertThat(problems).containsExactly("\$ lacks the field fieldsReadAt, which the schema requires when the field $list is present.")
    }

    @Test
    fun `refuses a fieldsReadAt that is not a UTC time`() {
        val problems = LaneSubjectSchemaCheck.problems(withLists.copy(fieldsReadAt = "2026-12-23T11:50:00+01:00").toJson())

        assertThat(problems).containsExactly("\$.fieldsReadAt does not match the pattern of the schema.")
    }

    @Test
    fun `refuses a current work list of more than 10 items`() {
        val items = (1..11).map { LaneItem("Work $it", LINK) }

        val problems = LaneSubjectSchemaCheck.problems(withLists.copy(currentWork = LaneList(total = 11, items = items)).toJson())

        assertThat(problems).containsExactly("\$.currentWork.items holds more items than the schema allows.")
    }

    @Test
    fun `refuses a blocker that names no blocking product, and names the blocker`() {
        val body = withLists.toJson().replace(",\"blockerProduct\":\"undercurrent\"", "")

        assertThat(LaneSubjectSchemaCheck.problems(body)).containsExactly("\$.blockers.items[0] lacks the field blockerProduct.")
    }

    @Test
    fun `refuses an ask whose link is not a GitHub issue or pull request`() {
        val asks = LaneList(total = 1, items = listOf(LaneItem("Approve the schema", "https://example.com/issues/8291")))

        val problems = LaneSubjectSchemaCheck.problems(withLists.copy(asks = asks).toJson())

        assertThat(problems).containsExactly("\$.asks.items[0].link does not match the pattern of the schema.")
    }

    @Test
    fun `accepts a list item title of 80 characters, the longest list item title the schema allows`() {
        val title = "a".repeat(80)

        val problems = LaneSubjectSchemaCheck.problems(withLists.copy(asks = LaneList(total = 1, items = listOf(LaneItem(title, LINK)))).toJson())

        assertThat(problems).isEmpty()
    }

    @Test
    fun `refuses a list item title of 81 characters, one longer than the schema allows`() {
        val title = "a".repeat(81)

        val problems = LaneSubjectSchemaCheck.problems(withLists.copy(asks = LaneList(total = 1, items = listOf(LaneItem(title, LINK)))).toJson())

        assertThat(problems).containsExactly("\$.asks.items[0].title is longer than the schema allows.")
    }

    @ParameterizedTest
    @MethodSource("fakeSecretMarkers")
    fun `refuses a list item title that holds a token marker, a key marker, a home path or an email address`(marker: String) {
        val pullRequests = LaneList(total = 1, items = listOf(LaneItem("before $marker after", LINK)))

        val problems = LaneSubjectSchemaCheck.problems(withLists.copy(pullRequests = pullRequests).toJson())

        assertThat(problems).contains("\$.pullRequests.items[0].title does not match the pattern of the schema.")
    }

    companion object {
        private const val LINK = "https://github.com/corekraft/kore/issues/8291"

        @JvmStatic
        fun oneListWithoutTime(): List<Arguments> =
            listOf(
                Arguments.of("currentWork", sampleSubject().copy(currentWork = LaneList(total = 1, items = listOf(LaneItem("Show the age of the full run", LINK))))),
                Arguments.of(
                    "blockers",
                    sampleSubject().copy(
                        blockers =
                            LaneList(
                                total = 1,
                                items = listOf(LaneBlocker("Wait for the token", LINK, "https://github.com/corekraft/kore/issues/8000", "undercurrent")),
                            ),
                    ),
                ),
                Arguments.of("asks", sampleSubject().copy(asks = LaneList(total = 1, items = listOf(LaneItem("Approve the schema", LINK))))),
                Arguments.of("pullRequests", sampleSubject().copy(pullRequests = LaneList(total = 1, items = listOf(LaneItem("Add the four lists", LINK))))),
            )

        @JvmStatic
        fun fakeSecretMarkers(): List<String> =
            listOf(
                join("ghp", "_"),
                join("github", "_pat_"),
                join("-----", "BEGIN"),
                join("/", "home", "/"),
                join("/", "Users", "/"),
                join("~", "/"),
                join("owner", "@", "example.com"),
            )

        private fun join(vararg parts: String): String = parts.joinToString("")
    }
}
