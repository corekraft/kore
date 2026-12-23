package dev.kore.agentruntime

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.ApplicationContext

@SpringBootTest
class ApplicationContextTest {
    @Autowired
    lateinit var context: ApplicationContext

    @Autowired
    lateinit var flags: FlagSource

    @Test
    fun `the application context starts`() {
        assertNotNull(context.getBean(Application::class.java))
    }

    @Test
    fun `the service as it ships starts no unmarked agent sandbox`() {
        assertFalse(context.getBean(AgentRuntimeSettings::class.java).unmarkedStartEnabled)
    }

    @Test
    fun `the service as it ships suspends no agent sandbox`() {
        assertFalse(context.getBean(AgentRuntimeSettings::class.java).suspendEnabled)
    }

    @Test
    fun `the api flag is off by default`() {
        assertFalse(flags.isOn(SANDBOX_API, "session-1"))
    }
}
