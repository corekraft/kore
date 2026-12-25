package dev.kore.lanes.push

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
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

    companion object {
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
