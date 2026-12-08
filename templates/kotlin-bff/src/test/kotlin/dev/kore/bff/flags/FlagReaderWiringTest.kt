package dev.kore.bff.flags

import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.nio.file.Files

@SpringBootTest
class FlagReaderWiringTest {
    @Autowired
    lateinit var flags: FlagReader

    @Test
    fun `the context wires one flag reader that reads the directory the kore flags directory setting names`() {
        assertTrue(flags.isOn("golden-path-example-banner"))
    }

    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun flagsDirectory(registry: DynamicPropertyRegistry) {
            val directory = Files.createTempDirectory("kore-flags")
            Files.writeString(directory.resolve("flags.json"), "{\"golden-path-example-banner\": true}")
            registry.add("kore.flags.directory") { directory.toString() }
        }
    }
}
