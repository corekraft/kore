package dev.kore.lanes.credentials

import dev.kore.lanes.github.FakeCredential
import java.io.IOException
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class ChartCredentialSourceTest {
    private val credential = FakeCredential.value

    @Test
    fun `reads lanes-github from the variable LANES_GITHUB when no file is configured`() {
        val source =
            ChartCredentialSource(
                filePath = "",
                environment = { name -> if (name == "LANES_GITHUB") credential else null },
                readFile = { error("no file is configured, so no file is read") },
            )

        assertThat(source.read("lanes-github")).isEqualTo(credential)
    }

    @Test
    fun `reads the file at the configured path and drops its line end`() {
        val source =
            ChartCredentialSource(
                filePath = "/run/lanes/github",
                environment = { null },
                readFile = { path -> if (path == "/run/lanes/github") "$credential\n" else error("wrong path $path") },
            )

        assertThat(source.read("lanes-github")).isEqualTo(credential)
    }

    @Test
    fun `reads the file and never the variable when a path is configured`() {
        val source =
            ChartCredentialSource(
                filePath = "/run/lanes/github",
                environment = { error("the variable is not read when a file is configured") },
                readFile = { credential },
            )

        assertThat(source.read("lanes-github")).isEqualTo(credential)
    }

    @Test
    fun `answers null when the variable is unset, so the credential is absent`() {
        val source = ChartCredentialSource(filePath = "", environment = { null }, readFile = { "" })

        assertThat(source.read("lanes-github")).isNull()
    }

    @Test
    fun `answers null when the variable holds only spaces, so the credential is absent`() {
        val source = ChartCredentialSource(filePath = "", environment = { "   " }, readFile = { "" })

        assertThat(source.read("lanes-github")).isNull()
    }

    @Test
    fun `refuses with the path and no value when the configured file cannot be read`() {
        val source =
            ChartCredentialSource(
                filePath = "/run/lanes/github",
                environment = { null },
                readFile = { throw IOException("permission denied") },
            )

        assertThatThrownBy { source.read("lanes-github") }
            .isInstanceOf(CredentialUnreadable::class.java)
            .hasMessageContaining("/run/lanes/github")
            .hasMessageNotContaining(credential)
    }

    @Test
    fun `counts a configured file path as configured, even when the file holds no value`() {
        assertThat(
                chartCredentialConfigured(filePath = "/run/lanes/github", environment = { null }, reference = "lanes-github")
            )
            .isTrue()
    }

    @Test
    fun `counts a variable with a value as configured`() {
        assertThat(
                chartCredentialConfigured(filePath = "", environment = { credential }, reference = "lanes-github")
            )
            .isTrue()
    }

    @Test
    fun `counts a variable of spaces as not configured, as the credential is absent`() {
        assertThat(
                chartCredentialConfigured(filePath = "", environment = { "   " }, reference = "lanes-github")
            )
            .isFalse()
    }

    @Test
    fun `counts no file path and no variable as not configured`() {
        assertThat(
                chartCredentialConfigured(filePath = "", environment = { null }, reference = "lanes-github")
            )
            .isFalse()
    }
}
