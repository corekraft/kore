package dev.kore.bff.flags

import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext
import java.nio.file.Files
import java.nio.file.Path

@SpringBootTest
class FlagsRouteTest {
    @Autowired
    private lateinit var context: WebApplicationContext

    private val mockMvc: MockMvc by lazy {
        MockMvcBuilders.webAppContextSetup(context).build()
    }

    @Test
    fun `GET api flags answers the app's own flags as JSON booleans, and nothing else`() {
        mockMvc.perform(get("/api/flags"))
            .andExpect(status().isOk)
            .andExpect(content().json("{\"golden-path-example-banner\": true}", true))
    }

    companion object {
        private val directory: Path = Files.createTempDirectory("kore-flags-route")

        @JvmStatic
        @DynamicPropertySource
        fun flagsDirectory(registry: DynamicPropertyRegistry) {
            Files.writeString(
                directory.resolve("flags.json"),
                "{\"golden-path-example-banner\": true, \"golden-path-example-text\": \"true\"}",
            )
            registry.add("kore.flags.directory") { directory.toString() }
        }
    }
}
