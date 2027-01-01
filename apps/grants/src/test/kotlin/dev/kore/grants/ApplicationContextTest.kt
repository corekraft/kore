package dev.kore.grants

import dev.kore.grants.decisions.PolicyStore
import dev.kore.grants.persistence.JdbiGrantStore
import dev.kore.grants.persistence.JdbiPolicyStore
import dev.kore.grants.persistence.TestDatabase
import dev.kore.grants.persistence.migrate
import dev.kore.grants.service.GrantService
import dev.kore.grants.service.GrantStore
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource

@SpringBootTest(
    properties = [
        "grants.expiry.enabled=true",
        "grants.caller-check.enabled=true",
        "grants.caller-tokens.issuer=https://keycloak.example/realms/platform",
        "grants.caller-tokens.jwk-set-uri=https://keycloak.example/realms/platform/protocol/openid-connect/certs",
    ],
)
class ApplicationContextTest {
    @Autowired
    private lateinit var grantService: GrantService

    @Autowired
    private lateinit var expiryScheduler: ExpiryScheduler

    @Autowired
    private lateinit var grantStore: GrantStore

    @Autowired
    private lateinit var policyStore: PolicyStore

    @Test
    fun `the application context starts and holds the grant service and the expiry scheduler`() {
        assertNotNull(grantService)
        assertNotNull(expiryScheduler)
    }

    @Test
    fun `the application context keeps grants in PostgreSQL through the JDBI grant store`() {
        assertInstanceOf(JdbiGrantStore::class.java, grantStore)
    }

    @Test
    fun `the application context keeps approval policies in PostgreSQL through the JDBI policy store`() {
        assertInstanceOf(JdbiPolicyStore::class.java, policyStore)
    }

    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun properties(registry: DynamicPropertyRegistry) {
            val database = TestDatabase.dataSource()
            migrate(database)
            val url: String = checkNotNull(database.getUrl()) { "The test database has no URL. Read TestDatabase.dataSource." }
            val user: String = checkNotNull(database.getUser()) { "The test database has no user. Read TestDatabase.dataSource." }
            val password: String = checkNotNull(database.getPassword()) { "The test database has no password. Read TestDatabase.dataSource." }
            registry.add("spring.datasource.url") { url }
            registry.add("spring.datasource.username") { user }
            registry.add("spring.datasource.password") { password }
            registry.add("spring.datasource.hikari.data-source-properties.sslmode") { "disable" }
        }
    }
}
