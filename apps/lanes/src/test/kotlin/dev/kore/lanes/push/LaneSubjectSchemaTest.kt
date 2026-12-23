package dev.kore.lanes.push

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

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
    fun `refuses a link that is not an issue or pull request under corekraft`() {
        val problems = LaneSubjectSchemaCheck.problems(body.replace("github.com/corekraft/kore", "example.com/kore"))

        assertThat(problems).contains("\$.requests[0].link does not match the pattern of the schema.")
    }

    @Test
    fun `refuses a sign outside the four the schema lists`() {
        val problems = LaneSubjectSchemaCheck.problems(body.replace("\"sign\":\"ok\"", "\"sign\":\"on time\""))

        assertThat(problems).contains("\$.requests[0].sign is not one of the values the schema allows.")
    }

    @Test
    fun `refuses a title that holds an email address`() {
        val problems = LaneSubjectSchemaCheck.problems(body.replace("Show the age of the full run", "owner@example.com"))

        assertThat(problems).contains("\$.requests[0].title does not match the pattern of the schema.")
    }

    @Test
    fun `refuses a title that holds a home path`() {
        val problems = LaneSubjectSchemaCheck.problems(body.replace("Show the age of the full run", "/home/agent/run"))

        assertThat(problems).contains("\$.requests[0].title does not match the pattern of the schema.")
    }
}
