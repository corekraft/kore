package dev.kore.grants

import dev.kore.grants.service.GrantService
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest

@SpringBootTest(
    properties = [
        "grants.expiry.enabled=true",
        "spring.autoconfigure.exclude=org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration",
    ],
)
class ApplicationContextTest {
    @Autowired
    private lateinit var grantService: GrantService

    @Autowired
    private lateinit var expiryScheduler: ExpiryScheduler

    @Test
    fun `the application context starts and holds the grant service and the expiry scheduler`() {
        assertNotNull(grantService)
        assertNotNull(expiryScheduler)
    }
}
