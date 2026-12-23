package dev.kore.lanes.flags

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path

class MountedStateFileTest {
    @TempDir
    lateinit var directory: Path

    @Test
    fun `reads no text when the state file does not exist`() {
        val reader = mountedStateFile(directory.resolve("flags.json"))

        assertThat(reader()).isNull()
    }

    @Test
    fun `reads the text of the state file when it exists`() {
        val file = directory.resolve("flags.json")
        Files.writeString(file, """{"lanes-view": true}""")

        assertThat(mountedStateFile(file)()).isEqualTo("""{"lanes-view": true}""")
    }

    @Test
    fun `lets a read failure other than a missing file reach the caller`() {
        val reader = mountedStateFile(Files.createDirectory(directory.resolve("flags.json")))

        assertThatThrownBy { reader() }.isInstanceOf(IOException::class.java)
    }
}
