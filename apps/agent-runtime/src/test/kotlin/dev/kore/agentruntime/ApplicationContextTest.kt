package dev.kore.agentruntime

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.ApplicationContext
import org.springframework.core.env.Environment

@SpringBootTest
class ApplicationContextTest {
    @Autowired
    lateinit var context: ApplicationContext

    @Autowired
    lateinit var environment: Environment

    @Test
    fun `the application context starts`() {
        assertNotNull(context.getBean(Application::class.java))
    }

    @Test
    fun `the api flag is off by default`() {
        assertEquals("false", environment.getProperty("agent-runtime.api.enabled"))
    }
}
