package dev.kore.agentruntime.access

import java.nio.file.Files
import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.io.TempDir
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class PersonValuesTest {
    @TempDir
    lateinit var directory: Path

    private fun write(name: String, value: String) = Files.writeString(directory.resolve(name), value)

    @Test
    fun `it reads the person and the owner login, without the white space around them`() {
        write("person-subject", " made-up-subject\n")
        write("owner-login", "made-up-login\n")

        val values = PersonValues.read("kore-terminal", directory)

        assertEquals("made-up-subject", values.subject)
        assertEquals("made-up-login", values.ownerLogin)
    }

    @ParameterizedTest(name = "{0} gives nobody")
    @ValueSource(strings = ["a missing mount", "a missing key", "an empty value", "white space"])
    fun nobody(case: String) {
        when (case) {
            "an empty value" -> listOf("person-subject", "owner-login").forEach { write(it, "") }
            "white space" -> listOf("person-subject", "owner-login").forEach { write(it, " \n\t ") }
        }
        val mount = if (case == "a missing mount") directory.resolve("absent") else directory

        val values = PersonValues.read("kore-terminal", mount)

        assertEquals("", values.subject)
        assertEquals("", values.ownerLogin)
    }

    @Test
    fun `the start log says that the person is set, and never the value`(output: CapturedOutput) {
        write("person-subject", "made-up-subject")
        write("owner-login", "made-up-login")

        PersonValues.read("kore-terminal", directory)

        assertTrue("person set: yes" in output.all, output.all)
        assertTrue("owner login set: yes" in output.all, output.all)
        assertFalse("made-up-subject" in output.all, output.all)
        assertFalse("made-up-login" in output.all, output.all)
    }

    @Test
    fun `a value that cannot be read counts as not set, and the warning names the fix`(output: CapturedOutput) {
        Files.createDirectory(directory.resolve("person-subject"))

        val values = PersonValues.read("kore-terminal", directory)

        assertEquals("", values.subject)
        assertTrue("person set: no" in output.all, output.all)
        assertTrue("person-subject" in output.all, output.all)
        assertTrue("agent-runtime-person, then restart the service" in output.all, output.all)
    }

    @ParameterizedTest(name = "with {0}, the start log says that no person is set")
    @ValueSource(strings = ["no subject", "no client id"])
    fun notSet(case: String, output: CapturedOutput) {
        if (case == "no client id") write("person-subject", "made-up-subject")

        PersonValues.read(if (case == "no client id") "" else "kore-terminal", directory)

        assertTrue("person set: no" in output.all, output.all)
        assertTrue("owner login set: no" in output.all, output.all)
    }
}
