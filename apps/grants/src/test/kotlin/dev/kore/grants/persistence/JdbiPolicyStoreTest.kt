package dev.kore.grants.persistence

import dev.kore.grants.decisions.NO_POLICY_VERSION
import dev.kore.grants.decisions.Policy
import dev.kore.grants.decisions.PolicyStore
import dev.kore.grants.decisions.PolicyStoreContract
import dev.kore.grants.decisions.StoredPolicy
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.sql.SQLException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class JdbiPolicyStoreTest : PolicyStoreContract() {
    @BeforeEach
    fun emptyTable() {
        check(TestDatabase.migrated) { "The test database did not migrate. Read the Flyway error in the test output." }
        TestDatabase.dataSource().connection.use { conn ->
            conn.createStatement().use { it.execute("TRUNCATE approval_policies") }
        }
    }

    override fun newStore(): PolicyStore = JdbiPolicyStore(TestDatabase.jdbi())

    @Test
    fun `each decision value reads back the same after the store starts again`() {
        val store = newStore()
        Policy.entries.forEach { store.put("provider-a", "service-${it.name}", it) }

        val started = JdbiPolicyStore(TestDatabase.jdbi())

        Policy.entries.forEach { policy ->
            assertThat(started.stored("provider-a", "service-${policy.name}")).isEqualTo(StoredPolicy(policy, 1))
        }
    }

    @Test
    fun `two replicas that write with the same expected version give one winner`() {
        val pool = Executors.newFixedThreadPool(2)
        try {
            repeat(RACE_ROUNDS) { round ->
                val service = "service-$round"
                val replicaA = JdbiPolicyStore(TestDatabase.jdbi())
                val replicaB = JdbiPolicyStore(TestDatabase.jdbi())
                replicaA.put("provider-a", service, Policy.REVIEW)
                val start = CountDownLatch(1)
                val writes = listOf(replicaA to Policy.APPROVE, replicaB to Policy.REFUSE).map { (replica, policy) ->
                    pool.submit<StoredPolicy?> {
                        start.await()
                        replica.putIfVersion("provider-a", service, policy, expectedVersion = 1)
                    }
                }

                start.countDown()
                val winners = writes.mapNotNull { it.get(RACE_TIMEOUT_SECONDS, TimeUnit.SECONDS) }

                assertThat(winners).hasSize(1)
                assertThat(replicaA.stored("provider-a", service)).isEqualTo(winners.single())
                assertThat(winners.single().version).isEqualTo(2)
            }
        } finally {
            pool.shutdownNow()
        }
    }

    @Test
    fun `a stored name of each decision reads back as that decision`() {
        Policy.entries.forEach { assertThat(policyNamed(it.name)).isEqualTo(it) }
    }

    @Test
    fun `a stored name the program does not know is refused and never read as approve`() {
        assertThatThrownBy { policyNamed("approve") }
            .isInstanceOf(IllegalStateException::class.java)
            .hasMessageContaining("`approve`")
        assertThatThrownBy { policyNamed("APPROVE_ALL") }
            .isInstanceOf(IllegalStateException::class.java)
            .hasMessageContaining("`APPROVE_ALL`")
    }

    @Test
    fun `the table refuses a policy name that no decision has`() {
        assertThatThrownBy { insertRawPolicy("APPROVE_ALL") }
            .isInstanceOf(SQLException::class.java)
    }

    @Test
    fun `the table refuses a lowercase name, which the program never writes`() {
        assertThatThrownBy { insertRawPolicy("approve") }
            .isInstanceOf(SQLException::class.java)
    }

    private fun insertRawPolicy(name: String) {
        TestDatabase.dataSource().connection.use { conn ->
            conn.prepareStatement(
                "INSERT INTO approval_policies (provider, service, policy, version) VALUES (?, ?, ?, ?)",
            ).use { ps ->
                ps.setString(1, "provider-a")
                ps.setString(2, "billing")
                ps.setString(3, name)
                ps.setInt(4, 1)
                ps.executeUpdate()
            }
        }
    }

    private companion object {
        const val RACE_ROUNDS = 20
        const val RACE_TIMEOUT_SECONDS = 30L
    }
}
