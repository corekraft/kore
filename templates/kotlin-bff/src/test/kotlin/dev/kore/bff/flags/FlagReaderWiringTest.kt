package dev.kore.bff.flags

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest

@SpringBootTest(properties = ["kore.flags.directory=/nonexistent/kore/flags"])
class FlagReaderWiringTest {
    @Autowired
    lateinit var flags: FlagReader

    @Test
    fun `the context wires one flag reader that reads every flag as off when the mount is absent`() {
        assertFalse(flags.isOn("golden-path-example-banner"))
    }
}
