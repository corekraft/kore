package dev.kore.lanes.flags

import dev.kore.lanes.view.signedInSession
import jakarta.servlet.Filter
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Nested
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.util.TestPropertyValues
import org.springframework.context.ApplicationContextInitializer
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.test.context.ContextConfiguration
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext
import java.io.File
import java.nio.file.Files
import java.nio.file.Path

object LanesViewStateFiles {
    private val directory: Path = Files.createTempDirectory("lanes-view-state").also { directory ->
        File(directory.toString()).deleteOnExit()
    }

    val present: Path = directory.resolve("flags.json").also { file ->
        Files.writeString(file, """{"lanes-view": true}""")
        File(file.toString()).deleteOnExit()
    }

    val absent: Path = directory.resolve("absent.json")
}

class PresentStateFileInitializer : ApplicationContextInitializer<ConfigurableApplicationContext> {
    override fun initialize(context: ConfigurableApplicationContext) {
        TestPropertyValues.of("lanes.flags.state-file=${LanesViewStateFiles.present}").applyTo(context)
    }
}

class AbsentStateFileInitializer : ApplicationContextInitializer<ConfigurableApplicationContext> {
    override fun initialize(context: ConfigurableApplicationContext) {
        TestPropertyValues.of("lanes.flags.state-file=${LanesViewStateFiles.absent}").applyTo(context)
    }
}

class LanesViewFromMountedStateFileTest {
    @Nested
    @SpringBootTest
    @ContextConfiguration(initializers = [PresentStateFileInitializer::class])
    inner class WhenTheStateFileHoldsLanesViewTrue {
        @Autowired
        private lateinit var context: WebApplicationContext

        @Autowired
        @Qualifier("springSecurityFilterChain")
        private lateinit var securityFilter: Filter

        private lateinit var mvc: MockMvc

        @BeforeEach
        fun buildTheMvcThroughTheSecurityChain() {
            mvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters<DefaultMockMvcBuilder>(securityFilter)
                .build()
        }

        @Test
        fun `gives the lanes index to a signed-in call, as it does with the flag on`() {
            val response = mvc.perform(get("/lanes").session(signedInSession())).andReturn().response

            assertThat(response.status).isEqualTo(200)
            assertThat(response.contentAsString).contains("<h1>Lanes</h1>")
        }
    }

    @Nested
    @SpringBootTest
    @ContextConfiguration(initializers = [AbsentStateFileInitializer::class])
    inner class WhenNoStateFileExists {
        @Autowired
        private lateinit var context: WebApplicationContext

        @Autowired
        @Qualifier("springSecurityFilterChain")
        private lateinit var securityFilter: Filter

        private lateinit var mvc: MockMvc

        @BeforeEach
        fun buildTheMvcThroughTheSecurityChain() {
            mvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters<DefaultMockMvcBuilder>(securityFilter)
                .build()
        }

        @Test
        fun `answers 404 to a signed-in call on the lanes index, as it does with the flag off`() {
            assertThat(LanesViewStateFiles.absent).doesNotExist()

            val response = mvc.perform(get("/lanes").session(signedInSession())).andReturn().response

            assertThat(response.status).isEqualTo(404)
        }
    }
}
